import pino from 'pino';
import NodeCache from 'node-cache';
import DeviceData from './models/MachineReading.js';
import MachineLotConfig from './models/machineLot.model.js';
import Machines from './models/machine.model.js';
import LotNumber from './models/lotNumber.model.js';

const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  transport: process.env.NODE_ENV === 'development' ? { target: 'pino-pretty' } : undefined
});

const lotCache = new NodeCache({ stdTTL: 60, checkperiod: 60 });

function decodeAsciiLot(nums) {
  return nums
    .reduce((str, reg) => {
      const char1 = String.fromCharCode(reg & 0xff);
      const char2 = String.fromCharCode((reg >> 8) & 0xff);
      return str + (reg & 0xff ? char1 : '') + ((reg >> 8) & 0xff ? char2 : '');
    }, '')
    .trim()
    .toUpperCase();
}

function computeFieldValue(field) {
  const count = Number(field?.count ?? 0);
  const valsRaw = Array.isArray(field?.values) ? field.values : [];
  const nums = valsRaw.slice(0, count).map(Number).filter(Number.isFinite);
  if (!nums.length) return null;
  if (field.fieldName === 'lotNumber') {
    return decodeAsciiLot(nums);
  }
  const logic = String(field.logic || 'addition').toLowerCase();
  if (logic === 'addition') return nums.reduce((sum, v) => sum + v, 0);
  if (logic === 'concatenation') {
    const value = nums.reduce((acc, v) => ((acc << 16) | (v & 0xffff)) >>> 0, 0);
    return value / 100;
  }
  if (logic === 'concatenationsigned' || logic === 'concatenationsi') {
    if (nums.length < 2) return null;
    const reg0 = nums[0];
    const reg1 = nums[1];
    const combined = (reg1 << 16) | (reg0 & 0xffff);
    const signedValue = combined >> 0;
    console.log(signedValue / 100);
    return signedValue / 100;
  }
  return nums[0];
}

async function resolveLotNumber(deviceId, machineId, lotFromMessage, customerId) {
  const cacheKey = `lot:${deviceId}:${machineId}`;
  if (lotFromMessage) {
    const normalizedLot = String(lotFromMessage).trim().toUpperCase();
    if (customerId) {
      Promise.all([
        LotNumber.findOneAndUpdate({ customerId, lotNumber: normalizedLot, isdeleted: false }, { $setOnInsert: { status: 'Active', activatedAt: new Date() } }, { upsert: true }),
        MachineLotConfig.findOneAndUpdate({ customerId, deviceId, machineId, lotNumber: normalizedLot, isdeleted: false }, { $set: { updatedAt: new Date() }, $setOnInsert: { createdBy: 'SYSTEM_IOT' } }, { upsert: true })
      ]).catch((err) => logger.error({ err, deviceId, machineId }, 'Lot Upsert Background Error'));
    }
    lotCache.set(cacheKey, normalizedLot);
    return normalizedLot;
  }
  if (lotCache.has(cacheKey)) return lotCache.get(cacheKey);
  const cfg = await MachineLotConfig.findOne({ deviceId, machineId, isdeleted: false }).sort({ updatedAt: -1 }).lean();
  const val = cfg?.lotNumber || null;
  if (val) lotCache.set(cacheKey, val);
  return val;
}

async function extractMachineValues({ deviceId, machine, machineIndex, customerId }) {
  const machineId = String(machine?.machineId || '').trim();
  if (!machineId) throw new Error(`machineId missing at machines[${machineIndex}]`);
  let liveWeight = 0;
  let accumulatedWeight = 0;
  let setValue = null;
  let lotFromMsg = null;
  const reads = Array.isArray(machine?.reads) ? machine.reads : [];
  for (const read of reads) {
    if (Number(read?.function) !== 3) continue;
    const fields = Array.isArray(read?.fields) ? read.fields : [];
    for (const f of fields) {
      const value = computeFieldValue(f);
      switch (f.fieldName) {
        case 'liveWeight':
          liveWeight = value ?? liveWeight;
          break;
        case 'accumulatedWeight':
          accumulatedWeight = value ?? accumulatedWeight;
          break;
        case 'setValue':
          setValue = value ?? setValue;
          break;
        case 'lotNumber':
          lotFromMsg = value;
          break;
      }
    }
  }
  const lotNumber = await resolveLotNumber(deviceId, machineId, lotFromMsg, customerId);
  return { machineId, liveWeight, accumulatedWeight, setValue, lotNumber };
}

export async function storeMessageRows({ messageId, body }) {
  const payload = JSON.parse(body);
  const deviceIdRaw = payload.deviceId.trim();
  const deviceId = deviceIdRaw.replace(/^dev-/i, '');
  const machineBase = await Machines.findOne({ deviceId, isdeleted: false }, { customerId: 1 }).lean();
  const customerId = machineBase?.customerId || null;
  const machines = Array.isArray(payload.machines) ? payload.machines : [];
  const docs = [];
  for (let idx = 0; idx < machines.length; idx++) {
    const values = await extractMachineValues({
      deviceId,
      machine: machines[idx],
      machineIndex: idx,
      customerId
    });
    docs.push({
      deviceId,
      ...values,
      customerId,
      deviceTimestampRaw: payload.timestamp,
      sourceMsg: { messageId, itemIndex: idx }
    });
  }
  if (!docs.length) return { inserted: 0, duplicates: 0 };
  try {
    const res = await DeviceData.insertMany(docs, { ordered: false });
    return { inserted: res.length, duplicates: docs.length - res.length };
  } catch (err) {
    const dupCount = err?.writeErrors?.filter((e) => e.code === 11000).length ?? 0;
    return { inserted: Math.max(docs.length - dupCount, 0), duplicates: dupCount };
  }
}
