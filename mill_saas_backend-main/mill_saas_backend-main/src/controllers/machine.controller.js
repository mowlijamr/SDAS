import mongoose from 'mongoose';
import constants from '../helpers/constants.js';
import DeviceData from '../models/MachineReading.js';
import Machines from '../models/machine.model.js';
import CotaJob from '../models/cotajob.model.js';
import Counter from '../models/counter.model.js';
import Devices from '../models/devices.model.js';
import DevicesMap from '../models/deviceMap.model.js';
import crypto from 'crypto';
import FotaVersion from '../models/firmware.model.js';
import FotaJob from '../models/fotajob.model.js';
import MachineLotConfig from '../models/machineLot.model.js';
import CustomerUser from '../models/cususer.model.js';
import Customer from '../models/customer.model.js';
import { buildCotaPayload } from '../helpers/cota.helper.js';
import { presignFirmwareUpload } from '../helpers/awsIot.helper.js';
import { calculateReportRange, canAccessReportMachine } from '../helpers/machineReport.js';
import { IoTDataPlaneClient, PublishCommand, UpdateThingShadowCommand } from '@aws-sdk/client-iot-data-plane';
import dotenv from 'dotenv';
dotenv.config();

function yyyymmdd(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

function getCmdTopic(iot) {
  return iot?.topics?.cmdSub || `devices/${iot?.thingName}/cmd/cota`;
}

export const getNextMachineId = async () => {
  const c = await Counter.findOneAndUpdate({ name: 'machine' }, { $inc: { seq: 1 } }, { new: true, upsert: true });
  const padded = String(c.seq).padStart(5, '0');
  return `MC${padded}`;
};

export const nextJobId = async () => {
  const day = yyyymmdd();
  const name = `cota_job:${day}`;
  const c = await Counter.findOneAndUpdate({ name }, { $inc: { seq: 1 } }, { new: true, upsert: true });
  const padded = String(c.seq).padStart(5, '0');
  return `CJ${day}-${padded}`;
};

async function publishCota({ endpoint, region, thingName, payload }) {
  const iotData = new IoTDataPlaneClient({ region, endpoint: `https://${endpoint}` });
  const shadowDoc = {
    state: {
      desired: {
        cota: payload
      }
    }
  };
  await iotData.send(
    new UpdateThingShadowCommand({
      thingName,
      payload: Buffer.from(JSON.stringify(shadowDoc))
    })
  );
}

const addmachine = async (req, res, next) => {
  const session = await Machines.startSession();
  session.startTransaction();
  try {
    const body = req.body;
    const machineId = await getNextMachineId();
    const machineDoc = await Machines.create(
      [
        {
          customerId: body.customerId,
          machineId,
          name: body.name,
          location: body.location ?? '',
          description: body.description ?? '',
          maxCapacity: body.maxCapacity ?? null,
          unit: body.unit ?? 'kg',
          imagePath: body.imagePath ?? null,
          deviceRef: body.deviceRef,
          deviceId: body.deviceId,
          comm: body.comm,
          status: 'Created',
          isdeleted: false,
          createdBy: req.body.userId || null,
          updatedBy: req.body.userId || null
        }
      ],
      { session }
    );
    const saved = machineDoc[0];
    const jobId = await nextJobId('COTA');
    const allMachines = await Machines.find({
      customerId: saved.customerId,
      deviceId: saved.deviceId,
      isdeleted: false
    })
      .session(session)
      .lean();
    const cotaPayload = buildCotaPayload({
      cotaID: jobId,
      deviceType: body.device_type || '1',
      machines: allMachines
    });
    const machinesSnapshot = allMachines.map((m) => ({
      machineId: m.machineId,
      name: m.name || '',
      host: m.comm?.host,
      port: m.comm?.port ?? 502,
      functionBlocks: (m.comm?.functionBlocks || []).map((fb) => ({
        code: fb.code,
        fields: Array.isArray(fb.fields)
          ? fb.fields.map((f) => ({
              fieldName: f.fieldName,
              startAddress: f.startAddress,
              count: f.count,
              logic: f.logic
            }))
          : [],
        startAddress: fb.startAddress,
        count: fb.count
      }))
    }));
    await CotaJob.updateMany(
      { customerId: saved.customerId, deviceId: saved.deviceId, status: 'queued', isdeleted: false },
      {
        $set: {
          status: 'cancelled',
          finishedAt: new Date(),
          'result.ok': false,
          'result.message': 'Superseded by a newer COTA job'
        }
      },
      { session }
    );
    await CotaJob.create(
      [
        {
          jobId,
          customerId: saved.customerId,
          deviceId: saved.deviceId,
          machineIds: allMachines.map((m) => m.machineId),
          machinesSnapshot,
          numMachines: allMachines.length,
          status: 'queued',
          triggeredBy: req.body.userId || null
        }
      ],
      { session }
    );
    const device = await Devices.findOne({ deviceId: saved.deviceId, isdeleted: false }).lean();
    if (!device || !device.iotdata?.endpoint || !device.iotdata?.thingName) {
      throw new Error('Device IoT data missing (endpoint/thingName).');
    }
    const region = process.env.AWS_REGION;
    const topic = getCmdTopic(device.iotdata);
    await session.commitTransaction();
    session.endSession();
    await publishCota({
      endpoint: device.iotdata.endpoint,
      region,
      thingName: device.iotdata?.thingName,
      payload: cotaPayload
    });
    return res.status(201).json({
      status: true,
      message: 'Machine created and COTA dispatched.',
      data: {
        machine: { _id: saved._id, machineId: saved.machineId, deviceId: saved.deviceId },
        cota: { jobId, topic, payload: cotaPayload }
      }
    });
  } catch (err) {
    await session.abortTransaction().catch(() => {});
    session.endSession();
    return next(err);
  }
};

const listMachines = async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const skip = (page - 1) * limit;
    const q = (req.query.q || '').trim();
    const status = (req.query.status || '').trim();
    const deviceId = (req.query.deviceId || '').trim();
    const customerId = (req.body.customerId || '').trim();
    if (!customerId) {
      return res.status(400).json({ status: false, message: 'customerId is required' });
    }
    const filter = {
      ...{ isdeleted: false, customerId },
      ...(status ? { status } : {}),
      ...(deviceId ? { deviceId } : {}),
      ...(q
        ? {
            $or: [{ name: new RegExp(q, 'i') }, { machineId: new RegExp(q, 'i') }, { deviceId: new RegExp(q, 'i') }, { location: new RegExp(q, 'i') }, { description: new RegExp(q, 'i') }]
          }
        : {})
    };
    const [rows, total] = await Promise.all([Machines.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), Machines.countDocuments(filter)]);
    let rowsWithLast = rows;
    if (rows.length) {
      const machineIds = rows.map((m) => (m.machineId || '').trim()).filter(Boolean);
      if (machineIds.length) {
        const lastAgg = await DeviceData.aggregate([
          { $match: { machineId: { $in: machineIds } } },
          { $sort: { machineId: 1, createdAt: -1 } },
          {
            $group: {
              _id: '$machineId',
              lastDeviceTs: { $max: '$deviceTimestampRaw' },
              lastCreatedAt: { $max: '$createdAt' },
              accumulatedWeight: { $first: '$accumulatedWeight' },
              liveWeight: { $first: '$liveWeight' }
            }
          },
          {
            $project: {
              _id: 1,
              accumulatedWeight: 1,
              liveWeight: 1,
              lastPublishedAt: {
                $cond: [{ $and: [{ $ne: ['$lastDeviceTs', null] }, { $ne: ['$lastDeviceTs', 0] }] }, { $multiply: ['$lastDeviceTs', 1000] }, { $toLong: '$lastCreatedAt' }]
              }
            }
          }
        ]);
        const statsMap = new Map(
          lastAgg.map((r) => [
            String(r._id),
            {
              lastPublishedAt: Number(r.lastPublishedAt) || null,
              accumulatedWeight: r.accumulatedWeight || 0,
              liveWeight: r.liveWeight || 0
            }
          ])
        );
        rowsWithLast = rows.map((m) => {
          const stats = statsMap.get(String(m.machineId)) || {};
          return {
            ...m,
            lastPublishedAt: stats.lastPublishedAt || null,
            accumulatedWeight: stats.accumulatedWeight || 0,
            liveWeight: stats.liveWeight || 0
          };
        });
      }
    }
    return res.json({
      status: true,
      message: 'OK',
      data: rowsWithLast,
      meta: { page, limit, total, pages: Math.ceil(total / limit) }
    });
  } catch (err) {
    next(err);
  }
};

const listMachinescus = async (req, res, next) => {
  try {
    const user = await CustomerUser.findOne({
      _id: req.user?.userId,
      isdeleted: false,
      status: 'active'
    }).select({ customerId: 1 }).lean();
    if (!user) return res.status(401).json({ status: false, message: 'Customer account is unavailable.' });
    const customerId = String(user.customerId);
    const filter = {
      isdeleted: false,
      customerId
    };
    const rows = await Machines.find(filter).sort({ createdAt: -1 }).lean();
    return res.json({
      status: true,
      message: 'OK',
      data: rows
    });
  } catch (err) {
    next(err);
  }
};

const editMachine = async (req, res, next) => {
  const session = await Machines.startSession();
  session.startTransaction();
  try {
    const id = req.body.recId;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ status: false, message: 'Invalid machine id.' });
    }
    const old = await Machines.findOne({ _id: id, isdeleted: false }).lean();
    if (!old) {
      await session.abortTransaction();
      session.endSession();
      return res.status(404).json({ status: false, message: 'Machine not found.' });
    }
    const body = req.body || {};
    const update = {
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.location !== undefined ? { location: body.location } : {}),
      ...(body.description !== undefined ? { description: body.description } : {}),
      ...(body.maxCapacity !== undefined ? { maxCapacity: body.maxCapacity } : {}),
      ...(body.unit !== undefined ? { unit: body.unit } : {}),
      ...(body.imagePath !== undefined ? { imagePath: body.imagePath } : {}),
      ...(body.comm !== undefined ? { comm: body.comm } : {}),
      updatedBy: req.body.userId || null
    };
    const commChanged = body.comm ? JSON.stringify(body.comm) !== JSON.stringify(old.comm || {}) : false;
    await Machines.updateOne({ _id: id }, { $set: update }, { session });
    if (!commChanged) {
      await session.commitTransaction();
      session.endSession();
      return res.json({ status: true, message: 'Machine updated.' });
    }
    const deviceId = body.deviceId || old.deviceId;
    const customerId = old.customerId;
    const deviceType = body.device_type || '1';
    const allMachines = await Machines.find({ customerId, deviceId, isdeleted: false }).session(session).lean();
    const jobId = await nextJobId('COTA');
    const machinesSnapshot = allMachines.map((m) => ({
      machineId: m.machineId,
      name: m.name || '',
      host: m.comm?.host,
      port: m.comm?.port ?? 502,
      functionBlocks: (m.comm?.functionBlocks || []).map((fb) => ({
        code: fb.code,
        fields: Array.isArray(fb.fields)
          ? fb.fields.map((f) => ({
              fieldName: f.fieldName,
              startAddress: f.startAddress,
              count: f.count,
              logic: f.logic
            }))
          : [],
        startAddress: fb.startAddress,
        count: fb.count
      }))
    }));
    const payload = buildCotaPayload({
      cotaID: jobId,
      deviceType,
      machines: allMachines
    });
    await CotaJob.updateMany(
      { customerId, deviceId, status: 'queued', isdeleted: false },
      {
        $set: {
          status: 'cancelled',
          finishedAt: new Date(),
          'result.ok': false,
          'result.message': 'Superseded by a newer COTA job'
        }
      },
      { session }
    );
    await CotaJob.create(
      [
        {
          jobId,
          customerId,
          deviceId,
          machineIds: allMachines.map((m) => m.machineId),
          machinesSnapshot,
          numMachines: allMachines.length,
          status: 'queued',
          triggeredBy: req.body.userId || null
        }
      ],
      { session }
    );
    const device = await Devices.findOne({ deviceId, isdeleted: false }).lean();
    if (!device?.iotdata?.endpoint || !device?.iotdata?.thingName) {
      throw new Error('Device IoT data missing (endpoint/thingName).');
    }
    const topic = getCmdTopic(device.iotdata);
    await session.commitTransaction();
    session.endSession();
    await publishCota({
      endpoint: device.iotdata.endpoint,
      region: process.env.AWS_REGION,
      thingName: device.iotdata.thingName,
      payload
    });
    return res.json({
      status: true,
      message: 'Machine updated and COTA dispatched.',
      data: { jobId, topic, payload }
    });
  } catch (err) {
    await session.abortTransaction().catch(() => {});
    session.endSession();
    next(err);
  }
};

const deleteMachine = async (req, res, next) => {
  const session = await Machines.startSession();
  session.startTransaction();
  try {
    const { machineId, customerId, reason } = req.body || {};
    if (!machineId || !customerId) {
      return res.status(400).json({ status: false, message: 'machineId and customerId are required.' });
    }
    const machine = await Machines.findOne({
      machineId,
      customerId,
      isdeleted: false
    }).session(session);
    if (!machine) {
      await session.abortTransaction();
      session.endSession();
      return res.status(404).json({ status: false, message: 'Machine not found or already removed.' });
    }
    const runningJob = await CotaJob.findOne({
      customerId,
      deviceId: machine.deviceId,
      status: 'running',
      isdeleted: false
    })
      .session(session)
      .lean();
    if (runningJob) {
      await session.abortTransaction();
      session.endSession();
      return res.status(409).json({
        status: false,
        message: `Cannot remove while COTA job ${runningJob.jobId} is running. Try again later or cancel that job.`
      });
    }
    await Machines.updateOne(
      { _id: machine._id },
      {
        $set: {
          isdeleted: true,
          status: 'Inactive',
          updatedBy: req.body.userId || null,
          'audit.lastRemoveReason': reason || 'N/A',
          'audit.lastRemovedAt': new Date()
        }
      },
      { session }
    );
    const remaining = await Machines.find({
      customerId,
      deviceId: machine.deviceId,
      isdeleted: false
    })
      .session(session)
      .lean();
    await CotaJob.updateMany(
      { customerId, deviceId: machine.deviceId, status: 'queued', isdeleted: false },
      {
        $set: {
          status: 'cancelled',
          finishedAt: new Date(),
          'result.ok': false,
          'result.message': 'Superseded by removal-triggered COTA'
        }
      },
      { session }
    );
    const jobId = await nextJobId('COTA');
    const machinesSnapshot = remaining.map((m) => ({
      machineId: m.machineId,
      name: m.name || '',
      host: m.comm?.host,
      port: m.comm?.port ?? 502,
      functionBlocks: (m.comm?.functionBlocks || []).map((fb) => ({
        code: fb.code,
        fields: Array.isArray(fb.fields)
          ? fb.fields.map((f) => ({
              fieldName: f.fieldName,
              startAddress: f.startAddress,
              count: f.count,
              logic: f.logic
            }))
          : [],
        startAddress: fb.startAddress,
        count: fb.count
      }))
    }));
    const device = await Devices.findOne({ deviceId: machine.deviceId, isdeleted: false }).session(session).lean();
    if (!device || !device.iotdata?.endpoint || !device.iotdata?.thingName) {
      throw new Error('Device IoT data missing (endpoint/thingName).');
    }
    const deviceType = '1';
    const cotaPayload = buildCotaPayload({
      cotaID: jobId,
      deviceType,
      machines: remaining
    });
    await CotaJob.create(
      [
        {
          jobId,
          customerId,
          deviceId: machine.deviceId,
          machineIds: remaining.map((m) => m.machineId),
          machinesSnapshot,
          numMachines: remaining.length,
          status: 'queued',
          triggeredBy: req.user?._id || null
        }
      ],
      { session }
    );
    const topic = getCmdTopic(device.iotdata);
    await session.commitTransaction();
    session.endSession();
    await publishCota({
      endpoint: device.iotdata.endpoint,
      region: process.env.AWS_REGION,
      thingName: device.iotdata.thingName,
      payload: cotaPayload
    });
    return res.json({
      status: true,
      message: 'Machine removed and COTA dispatched.',
      data: {
        removed: { _id: machine._id, machineId: machine.machineId },
        remainingCount: remaining.length,
        cota: { jobId, topic }
      }
    });
  } catch (err) {
    await session.abortTransaction().catch(() => {});
    session.endSession();
    return next(err);
  }
};

const getoneMachine = async (req, res, next) => {
  try {
    const customerId = String(req.body.customerId || '').trim();
    const _id = String(req.body.machineId || '').trim();
    if (!customerId || !_id) {
      return res.status(400).json({ status: false, message: 'customerId and (machineId or _id) are required.' });
    }
    const readingsColl = DeviceData.collection.name;
    const nowMs = Date.now();
    const thresholdMs = 300 * 1000;
    const matchStage = {
      isdeleted: false,
      customerId,
      _id: new mongoose.Types.ObjectId(_id)
    };
    const pipeline = [
      { $match: matchStage },
      {
        $lookup: {
          from: readingsColl,
          let: { dId: '$deviceId', mId: '$machineId' },
          pipeline: [
            { $match: { $expr: { $and: [{ $eq: ['$deviceId', '$$dId'] }, { $eq: ['$machineId', '$$mId'] }] } } },
            { $sort: { createdAt: -1, _id: -1 } },
            { $limit: 1 },
            {
              $project: {
                _id: 1,
                liveWeight: 1,
                accumulatedWeight: 1,
                deviceTimestampRaw: 1,
                setValue: 1,
                lotNumber: 1,
                createdAt: 1,
                sourceMsg: 1
              }
            }
          ],
          as: 'latestReading'
        }
      },
      { $unwind: { path: '$latestReading', preserveNullAndEmptyArrays: true } },
      {
        $addFields: {
          lastSeenTs: {
            $ifNull: ['$latestReading.deviceTimestampRaw', { $toLong: '$latestReading.createdAt' }]
          },
          online: {
            $lte: [
              {
                $subtract: [nowMs, { $ifNull: ['$latestReading.deviceTimestampRaw', { $toLong: '$latestReading.createdAt' }] }]
              },
              thresholdMs
            ]
          }
        }
      },
      {
        $project: {
          _id: 1,
          customerId: 1,
          machineId: 1,
          name: 1,
          location: 1,
          description: 1,
          maxCapacity: 1,
          unit: 1,
          imagePath: 1,
          deviceRef: 1,
          deviceId: 1,
          status: 1,
          comm: 1,
          createdAt: 1,
          updatedAt: 1,
          latestReading: 1,
          online: 1,
          lastSeenTs: 1
        }
      },
      { $limit: 1 }
    ];
    const docs = await Machines.aggregate(pipeline).exec();
    if (!docs.length) {
      return res.status(404).json({ status: false, message: 'Machine not found.' });
    }
    const lotNumber = await MachineLotConfig.findOne({ isdeleted: false, machineId: req.body.machineId, customerId: req.body.customerId });
    docs[0].lotNumber = lotNumber?.lotNumber || null;
    return res.json({ status: true, message: 'OK', data: docs[0] });
  } catch (err) {
    next(err);
  }
};

const getMachinestats = async (req, res, next) => {
  try {
    const customerId = String(req.body.customerId || '').trim();
    if (!customerId) {
      return res.status(400).json({ status: false, message: 'customerId is required' });
    }
    const readingsColl = DeviceData.collection.name;
    const nowMs = Date.now();
    const thresholdMs = 300 * 1000;

    const pipeline = [
      { $match: { isdeleted: false, customerId } },
      {
        $lookup: {
          from: readingsColl,
          let: { dId: '$deviceId', mId: '$machineId' },
          pipeline: [{ $match: { $expr: { $and: [{ $eq: ['$deviceId', '$$dId'] }, { $eq: ['$machineId', '$$mId'] }] } } }, { $sort: { createdAt: -1, _id: -1 } }, { $limit: 1 }, { $project: { _id: 1, deviceTimestampRaw: 1, createdAt: 1, sourceMsg: 1 } }],
          as: 'latestReading'
        }
      },
      { $unwind: { path: '$latestReading', preserveNullAndEmptyArrays: true } },
      {
        $addFields: {
          _lastSeenTs: { $ifNull: ['$latestReading.deviceTimestampRaw', { $toLong: '$latestReading.createdAt' }] },
          _online: {
            $lte: [{ $subtract: [nowMs, { $ifNull: ['$latestReading.deviceTimestampRaw', { $toLong: '$latestReading.createdAt' }] }] }, thresholdMs]
          },
          _hasError: {
            $cond: [{ $ifNull: ['$latestReading', false] }, { $toBool: '$latestReading.sourceMsg.error' }, true]
          }
        }
      },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          active: { $sum: { $cond: ['$_online', 1, 0] } },
          paused: { $sum: { $cond: [{ $eq: ['$status', 'Inactive'] }, 1, 0] } },
          errors: { $sum: { $cond: ['$_hasError', 1, 0] } }
        }
      }
    ];
    const [row] = await Machines.aggregate(pipeline).exec();
    const result = row || { total: 0, active: 0, paused: 0, errors: 0 };
    return res.json({
      status: true,
      message: 'OK',
      data: result
    });
  } catch (err) {
    next(err);
  }
};

const latestPerMachine = async (req, res, next) => {
  try {
    const customerId = req.body.customerId.trim();
    if (!customerId) {
      return res.status(400).json({ status: false, message: 'customerId is required' });
    }
    const readingsColl = DeviceData.collection.name;
    const nowMs = Date.now();
    const thresholdMs = Number(300) * 1000;
    const pipeline = [
      {
        $match: {
          customerId,
          isdeleted: false
        }
      },
      {
        $project: {
          _id: 1,
          customerId: 1,
          machineId: 1,
          name: 1,
          location: 1,
          description: 1,
          maxCapacity: 1,
          unit: 1,
          imagePath: 1,
          deviceId: 1,
          status: 1,
          createdAt: 1,
          updatedAt: 1
        }
      },
      {
        $lookup: {
          from: readingsColl,
          let: { dId: '$deviceId', mId: '$machineId' },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [{ $eq: ['$deviceId', '$$dId'] }, { $eq: ['$machineId', '$$mId'] }]
                }
              }
            },
            { $sort: { createdAt: -1, _id: -1 } },
            { $limit: 1 },
            {
              $project: {
                _id: 1,
                liveWeight: 1,
                accumulatedWeight: 1,
                deviceTimestampRaw: 1,
                setValue: 1,
                lotNumber: 1,
                createdAt: 1,
                sourceMsg: 1
              }
            }
          ],
          as: 'latestReading'
        }
      },
      { $unwind: { path: '$latestReading', preserveNullAndEmptyArrays: true } },
      {
        $addFields: {
          lastSeenTs: {
            $ifNull: ['$latestReading.deviceTimestampRaw', { $toLong: '$latestReading.createdAt' }]
          },
          online: {
            $lte: [
              {
                $subtract: [
                  nowMs,
                  {
                    $ifNull: ['$latestReading.deviceTimestampRaw', { $toLong: '$latestReading.createdAt' }]
                  }
                ]
              },
              thresholdMs
            ]
          }
        }
      },
      {
        $project: {
          _id: 1,
          customerId: 1,
          machineId: 1,
          name: 1,
          location: 1,
          description: 1,
          maxCapacity: 1,
          unit: 1,
          imagePath: 1,
          deviceId: 1,
          status: 1,
          machineCreatedAt: '$createdAt',
          machineUpdatedAt: '$updatedAt',
          readingId: '$latestReading._id',
          liveWeight: '$latestReading.liveWeight',
          accumulatedWeight: '$latestReading.accumulatedWeight',
          deviceTimestampRaw: '$latestReading.deviceTimestampRaw',
          setValue: '$latestReading.setValue',
          lotNumber: '$latestReading.lotNumber',
          readingCreatedAt: '$latestReading.createdAt',
          sourceMsg: '$latestReading.sourceMsg',
          online: 1,
          lastSeenTs: 1
        }
      },
      { $sort: { machineId: 1 } }
    ];
    const data = await Machines.aggregate(pipeline).exec();
    return res.json({ status: true, message: 'OK', data });
  } catch (err) {
    next(err);
  }
};

const parseToNumber = (v) => {
  if (v === undefined || v === null || v === '') return NaN;
  const asNum = Number(v);
  if (Number.isFinite(asNum)) return asNum;
  const t = Date.parse(v); // ISO → ms
  return Number.isFinite(t) ? t : NaN;
};

const toEpochSeconds = (v) => {
  const n = parseToNumber(v);
  if (!Number.isFinite(n)) return NaN;
  return n >= 1e12 ? Math.floor(n / 1000) : Math.floor(n);
};

const CHUNK_SIZE = 500;
const chunk = (arr, size) => {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
};

const listByTimeRange = async (req, res, next) => {
  try {
    const sortDir = String(req.query.sort || 'desc').toLowerCase() === 'asc' ? 1 : -1;
    const user = await CustomerUser.findOne({
      _id: req.user?.userId,
      isdeleted: false,
      status: 'active'
    }).select({ customerId: 1, role: 1, machineIds: 1 }).lean();
    if (!user) return res.status(401).json({ status: false, message: 'Customer account is unavailable.' });
    const customerId = String(user.customerId);
    const routeMachineId = String(req.query.machineId || '').trim();
    let startSec = toEpochSeconds(req.query.start);
    let endSec = Number.isFinite(toEpochSeconds(req.query.end)) ? toEpochSeconds(req.query.end) : Math.floor(Date.now() / 1000);
    if (user.role !== 'admin') {
      const period = String(req.query.period || '');
      if (!['today', 'lastMonth'].includes(period)) {
        return res.status(403).json({
          status: false,
          message: 'Workers may only access today or last month reports.'
        });
      }
      if (!routeMachineId || !canAccessReportMachine(routeMachineId, user)) {
        return res.status(403).json({
          status: false,
          message: 'Workers must select one machine assigned to their account.'
        });
      }
      const customer = await Customer.findOne({
        _id: user.customerId,
        isdeleted: false,
        status: 'Active'
      }).select({ reportingTimezone: 1 }).lean();
      if (!customer) return res.status(401).json({ status: false, message: 'Customer account is unavailable.' });
      const range = calculateReportRange({
        period,
        timeZone: customer.reportingTimezone || process.env.SDAS_REPORT_TIMEZONE || 'Asia/Kolkata'
      });
      startSec = Math.floor(range.start.getTime() / 1000);
      endSec = Math.floor(range.end.getTime() / 1000);
    }
    if (!Number.isFinite(startSec)) {
      return res.status(400).json({ status: false, message: 'start is required (ISO, epoch seconds, or epoch ms).' });
    }
    if (!Number.isFinite(endSec)) {
      return res.status(400).json({ status: false, message: 'end must be a valid ISO, epoch seconds, or epoch ms.' });
    }
    if (endSec < startSec) {
      return res.status(400).json({ status: false, message: 'end must be >= start.' });
    }
    let machineIds = [];
    if (routeMachineId) {
      const m = await Machines.findOne({
        isdeleted: false,
        customerId,
        $or: [{ machineId: routeMachineId }]
      })
        .select({ machineId: 1 })
        .lean();
      if (!m) {
        return res.status(404).json({
          status: false,
          message: 'Machine not found for this customer.'
        });
      }
      machineIds = [m.machineId];
    } else {
      const rows = await Machines.find({ isdeleted: false, customerId }).select({ machineId: 1 }).lean();
      if (!rows.length) {
        return res.status(200).json({
          status: true,
          message: 'OK',
          meta: { from: startSec, to: endSec, count: 0 },
          data: []
        });
      }
      machineIds = rows.map((r) => r.machineId).filter(Boolean);
    }
    const projection = {
      _id: 1,
      deviceId: 1,
      machineId: 1,
      deviceTimestampRaw: 1,
      liveWeight: 1,
      accumulatedWeight: 1,
      setValue: 1,
      lotNumber: 1,
      createdAt: 1
    };
    const sortSpec = { deviceTimestampRaw: sortDir, _id: sortDir };
    const hint = { machineId: 1, deviceTimestampRaw: -1 };
    let data = [];
    if (machineIds.length <= CHUNK_SIZE) {
      data = await DeviceData.find({
        machineId: { $in: machineIds },
        deviceTimestampRaw: { $gte: startSec, $lte: endSec }
      })
        .select(projection)
        .sort(sortSpec)
        .hint(hint)
        .lean({ getters: false, virtuals: false });
    } else {
      const chunks = chunk(machineIds, CHUNK_SIZE);
      const partPromises = chunks.map((ids) =>
        DeviceData.find({
          machineId: { $in: ids },
          deviceTimestampRaw: { $gte: startSec, $lte: endSec }
        })
          .select(projection)
          .sort(sortSpec)
          .hint(hint)
          .lean({ getters: false, virtuals: false })
      );
      const parts = await Promise.all(partPromises);
      data = parts.flat();
      data.sort((a, b) => {
        if (sortDir === 1) {
          if (a.deviceTimestampRaw !== b.deviceTimestampRaw) return a.deviceTimestampRaw - b.deviceTimestampRaw;
          return String(a._id).localeCompare(String(b._id));
        } else {
          if (a.deviceTimestampRaw !== b.deviceTimestampRaw) return b.deviceTimestampRaw - a.deviceTimestampRaw;
          return String(b._id).localeCompare(String(a._id));
        }
      });
    }
    return res.json({
      status: true,
      message: 'OK',
      meta: { from: startSec, to: endSec, count: data.length },
      data,
      count: data.length
    });
  } catch (err) {
    return next(err);
  }
};

const getlatestCota = async (req, res, next) => {
  try {
    const deviceId = String(req.body.deviceId || '').trim();
    if (!deviceId) {
      return res.status(400).json({ status: false, message: 'Query param "deviceId" is required.' });
    }
    const job = await CotaJob.findOne({
      deviceId,
      status: 'queued',
      isdeleted: { $ne: true }
    })
      .sort({ queuedAt: -1, createdAt: -1 })
      .lean();
    if (!job) {
      const fota = await FotaJob.findOne({
        deviceId,
        status: 'queued',
        isdeleted: false
      })
        .sort({ queuedAt: -1, createdAt: -1 })
        .lean();
      if (!fota) {
        return res.status(204).send({
          status: true,
          cota: false,
          fota: false,
          fota_url: '',
          fotaID: null,
          cota_dtl: null,
          message: 'No Cota or Fota Update Found'
        });
      }
      return res.status(200).json({
        status: true,
        cota: false,
        fota: true,
        fota_url: fota.firmwareUrl || '',
        fotaID: fota.jobId,
        cota_dtl: null,
        message: 'FOTA available'
      });
    }
    const link = await DevicesMap.findOne({
      customerId: job.customerId,
      deviceId: job.deviceId,
      isdeleted: false
    })
      .select({ frequency: 1, ethIp: 1, ethGw: 1, ethMask: 1 })
      .lean();
    const frequency = link?.frequency ?? null;
    const ethIp = link?.ethIp ?? null;
    const ethGw = link?.ethGw ?? null;
    const ethMask = link?.ethMask ?? null;
    const snapshots = Array.isArray(job.machinesSnapshot) ? job.machinesSnapshot : [];
    const payload = buildCotaPayload({
      cotaID: job.jobId,
      deviceType: '1',
      frequency,
      machines: snapshots
    });
    const fota = await FotaJob.findOne({
      deviceId,
      status: 'queued',
      isdeleted: false
    })
      .sort({ queuedAt: -1, createdAt: -1 })
      .lean();
    return res.status(200).json({
      status: true,
      cota: true,
      fota: !!fota,
      ethIp: ethIp,
      ethGw: ethGw,
      ethMask: ethMask,
      fota_url: fota?.firmwareUrl || '',
      fotaID: fota?.jobId || null,
      cota_dtl: payload,
      message: fota ? 'COTA + FOTA available' : 'Next Cota details Found'
    });
  } catch (err) {
    console.log('err ', err);
    return next(err);
  }
};

const updatedCota = async (req, res, next) => {
  try {
    const { deviceId, status } = req.body || {};
    if (!req.body.cotaID || !deviceId) {
      return res.status(400).json({ status: false, message: 'cotaID, deviceId and boolean ok are required.' });
    }
    const s = String(status || '')
      .toLowerCase()
      .trim();
    if (!['passed', 'failed'].includes(s)) {
      return res.status(400).json({ status: false, message: 'Status must be either "passed" or "failed".' });
    }
    const job = await CotaJob.findOneAndUpdate(
      { jobId: req.body.cotaID, deviceId, isdeleted: { $ne: true } },
      {
        $set: {
          status,
          finishedAt: new Date()
        }
      },
      { new: true }
    ).lean();
    if (!job) {
      return res.status(404).json({ status: false, message: 'Job not found.' });
    }
    let machinesUpdated = 0;
    if (status === 'passed') {
      const matchByIds = Array.isArray(job.machineIds) && job.machineIds.length ? { machineId: { $in: job.machineIds } } : {};
      const upd = await Machines.updateMany(
        { deviceId: job.deviceId, isdeleted: false, ...matchByIds },
        {
          $set: {
            status: 'Active',
            updatedBy: req.user?._id || null,
            updatedAt: new Date()
          }
        }
      );
      machinesUpdated = upd?.modifiedCount ?? 0;
    }
    return res.status(200).json({ status: true, message: 'Job updated', jobId: job.jobId, finalStatus: job.status, machinesActivated: machinesUpdated });
  } catch (err) {
    return next(err);
  }
};

const getCustomerDashboard = async (req, res, next) => {
  try {
    const customerId = String(req.body?.customerId || '').trim();
    if (!customerId) {
      return res.status(400).json({ status: false, message: 'customerId is required' });
    }
    const limit = Math.min(Number(req.query?.limit || 5), 50);
    const nowMs = Date.now();
    const dayAgoMs = nowMs - 24 * 60 * 60 * 1000;
    const thresholdMs = 300 * 1000;
    const readingsColl = DeviceData.collection.name;
    const basePipeline = [
      { $match: { customerId, isdeleted: false } },
      {
        $project: {
          _id: 1,
          customerId: 1,
          machineId: 1,
          name: 1,
          location: 1,
          maxCapacity: 1,
          unit: 1,
          deviceId: 1,
          createdAt: 1,
          updatedAt: 1
        }
      },
      {
        $lookup: {
          from: readingsColl,
          let: { dId: '$deviceId', mId: '$machineId' },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [{ $eq: ['$deviceId', '$$dId'] }, { $eq: ['$machineId', '$$mId'] }]
                }
              }
            },
            { $sort: { createdAt: -1, _id: -1 } },
            { $limit: 1 },
            {
              $project: {
                _id: 1,
                liveWeight: 1,
                accumulatedWeight: 1,
                deviceTimestampRaw: 1,
                setValue: 1,
                lotNumber: 1,
                createdAt: 1,
                sourceMsg: 1
              }
            }
          ],
          as: 'latestReading'
        }
      },
      { $unwind: { path: '$latestReading', preserveNullAndEmptyArrays: true } },
      {
        $addFields: {
          _lastTs: {
            $ifNull: ['$latestReading.deviceTimestampRaw', { $toLong: '$latestReading.createdAt' }]
          },
          _online: {
            $lte: [
              {
                $subtract: [
                  nowMs,
                  {
                    $ifNull: ['$latestReading.deviceTimestampRaw', { $toLong: '$latestReading.createdAt' }]
                  }
                ]
              },
              thresholdMs
            ]
          }
        }
      },
      {
        $project: {
          _id: 1,
          machineId: 1,
          name: 1,
          location: 1,
          unit: 1,
          deviceId: 1,
          lastTs: '$_lastTs',
          online: '$_online',
          liveWeight: '$latestReading.liveWeight',
          readingCreatedAt: '$latestReading.createdAt'
        }
      }
    ];
    const [totalMachines, cardsAgg] = await Promise.all([
      Machines.countDocuments({ isdeleted: false, customerId }),
      Machines.aggregate([
        ...basePipeline,
        {
          $group: {
            _id: null,
            onlineMachines: { $sum: { $cond: ['$online', 1, 0] } },
            activeDevicesSet: { $addToSet: { $cond: ['$online', '$deviceId', null] } }
          }
        },
        {
          $project: {
            _id: 0,
            onlineMachines: 1,
            activeDevices: {
              $size: {
                $filter: {
                  input: '$activeDevicesSet',
                  as: 'd',
                  cond: { $ne: ['$$d', null] }
                }
              }
            }
          }
        }
      ])
    ]);
    const cards = cardsAgg?.[0] || { onlineMachines: 0, activeDevices: 0 };
    const errorsAgg = await DeviceData.aggregate([
      {
        $match: {
          customerId,
          createdAt: { $gte: new Date(dayAgoMs), $lte: new Date(nowMs) }
        }
      },
      {
        $project: {
          err: {
            $or: [{ $eq: ['$sourceMsg.status', 'error'] }, { $eq: ['$sourceMsg.error', true] }, { $eq: ['$sourceMsg.header.event', 'error'] }]
          }
        }
      },
      { $group: { _id: null, errors: { $sum: { $cond: ['$err', 1, 0] } } } }
    ]);
    const errors24h = errorsAgg?.[0]?.errors || 0;
    const topRows = await Machines.aggregate([
      ...basePipeline,
      {
        $addFields: {
          sortTs: { $ifNull: ['$lastTs', { $toLong: '$createdAt' }] }
        }
      },
      { $sort: { sortTs: -1 } },
      { $limit: limit },
      {
        $project: {
          _id: 1,
          machineId: 1,
          name: 1,
          deviceId: 1,
          status: { $cond: ['$online', 'Online', 'Offline'] },
          lastValue: '$liveWeight',
          unit: 1,
          updatedAt: '$lastTs'
        }
      }
    ]);
    return res.status(200).json({
      status: true,
      message: 'OK',
      from: dayAgoMs,
      to: nowMs,
      cards: {
        totalMachines,
        onlineMachines: cards.onlineMachines || 0,
        activeDevices: cards.activeDevices || 0,
        errors24h
      },
      myMachines: topRows.map((r) => ({
        _id: r._id,
        machineId: r.machineId,
        name: r.name,
        deviceId: r.deviceId || '—',
        status: r.status,
        lastValue: r.lastValue ?? null,
        unit: (r.unit || 'kg').toLowerCase() === 'kg' ? 'Kg' : String(r.unit || '').toUpperCase(),
        updatedAt: Number(r.updatedAt || 0)
      }))
    });
  } catch (err) {
    return next(err);
  }
};

function newFotaJobId() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const rand = Math.floor(Math.random() * 10000)
    .toString()
    .padStart(4, '0');
  return `FJ${y}${m}${day}-${rand}`;
}

const presignFirmware = async (req, res, next) => {
  try {
    const { modelNumber, version, fileName, contentType } = req.body || {};
    if (!modelNumber || !version || !fileName || !contentType) {
      return res.status(400).json({ status: false, message: 'modelNumber, version, fileName, contentType are required.' });
    }
    const { url, fields, s3Key, fileUrl } = await presignFirmwareUpload({
      modelNumber,
      version,
      fileName,
      contentType
    });
    return res.status(200).json({
      status: true,
      message: 'Presign successful',
      data: { url, fields, s3Key, fileUrl }
    });
  } catch (err) {
    return next(err);
  }
};

const createFirmwareVersion = async (req, res, next) => {
  try {
    const { modelNumber, version, s3Key, fileUrl, contentType, notes } = req.body || {};
    if (!modelNumber || !version || !s3Key || !fileUrl) {
      return res.status(400).json({ status: false, message: 'modelNumber, version, s3Key, fileUrl are required.' });
    }
    const doc = await FotaVersion.findOneAndUpdate({ modelNumber, version, isdeleted: false }, { modelNumber, version, s3Key, fileUrl, contentType: contentType || 'application/octet-stream', notes: notes || '' }, { upsert: true, new: true });
    return res.status(200).json({ status: true, message: 'Firmware version saved', data: doc });
  } catch (err) {
    return next(err);
  }
};

async function getCustomerDevices(customerId) {
  const links = await DevicesMap.find({ customerId, isdeleted: false }).select({ deviceId: 1 }).lean();
  const deviceIds = Array.from(new Set(links.map((l) => l.deviceId)));
  if (!deviceIds.length) return [];
  const devices = await Devices.find({ deviceId: { $in: deviceIds }, isdeleted: false })
    .select({ deviceId: 1, modelNumber: 1 })
    .lean();
  return devices;
}

async function deviceBelongsToCustomer(customerId, deviceId) {
  const link = await DevicesMap.findOne({ customerId, deviceId, isdeleted: false }).select({ _id: 1 }).lean();
  return !!link;
}

const pushFota = async (req, res, next) => {
  try {
    const { customerId, deviceId, modelNumber, version } = req.body || {};
    if (!customerId || !modelNumber || !version) {
      return res.status(400).json({ status: false, message: 'customerId, modelNumber, version are required.' });
    }
    const ver = await FotaVersion.findOne({ modelNumber, version, isdeleted: false }).lean();
    if (!ver) return res.status(404).json({ status: false, message: 'Firmware version not found.' });
    let targets = [];
    if (deviceId) {
      const ok = await deviceBelongsToCustomer(customerId, deviceId);
      if (!ok) {
        return res.status(403).json({ status: false, message: 'Device does not belong to the customer.' });
      }
      const dev = await Devices.findOne({ deviceId, isdeleted: false }).select({ deviceId: 1, modelNumber: 1 }).lean();
      if (!dev) return res.status(404).json({ status: false, message: 'Device not found.' });
      targets.push({ deviceId: dev.deviceId, modelNumber: dev.modelNumber });
    } else {
      const devices = await getCustomerDevices(customerId);
      if (!devices.length) return res.status(404).json({ status: false, message: 'No devices found for the customer.' });
      targets = devices.filter((d) => String(d.modelNumber) === String(modelNumber)).map((d) => ({ deviceId: d.deviceId, modelNumber: d.modelNumber }));
      if (!targets.length) {
        return res.status(404).json({ status: false, message: 'No devices with the requested modelNumber under this customer.' });
      }
    }
    const created = [];
    for (const t of targets) {
      const exists = await FotaJob.findOne({
        customerId,
        deviceId: t.deviceId,
        firmwareKey: ver.s3Key,
        status: 'queued',
        isdeleted: false
      }).lean();
      if (exists) continue;
      const job = await FotaJob.create({
        jobId: newFotaJobId(),
        customerId,
        deviceId: t.deviceId,
        modelNumber: t.modelNumber,
        version: ver.version,
        firmwareKey: ver.s3Key,
        firmwareUrl: ver.fileUrl,
        status: 'queued',
        queuedAt: new Date(),
        triggeredBy: req?.user?._id || null
      });
      created.push({ deviceId: t.deviceId, jobId: job.jobId });
    }
    return res.status(200).json({
      status: true,
      message: created.length ? `Queued ${created.length} FOTA job(s).` : 'No new jobs created (already queued).',
      data: created
    });
  } catch (err) {
    return next(err);
  }
};

const updateDeviceStaticIp = async (req, res, next) => {
  const session = await DevicesMap.startSession();
  session.startTransaction();
  try {
    const { customerId, deviceId, ethIp, ethGw, ethMask } = req.body || {};
    const ip = String(ethIp || '').trim();
    if (!customerId || !deviceId || !ip) {
      await session.abortTransaction().catch(() => {});
      session.endSession();
      return res.status(400).json({ status: false, message: 'customerId, deviceId and ethIp are required.' });
    }
    const link = await DevicesMap.findOne({
      customerId,
      deviceId,
      isdeleted: false
    }).session(session);
    if (!link) {
      await session.abortTransaction().catch(() => {});
      session.endSession();
      return res.status(404).json({ status: false, message: 'Device link not found for this customer.' });
    }
    const oldIp = link.ethIp || null;
    if (oldIp === ip) {
      await session.commitTransaction();
      session.endSession();
      return res.status(200).json({
        status: true,
        message: 'No change in ethIp.',
        data: { ethIp: ip }
      });
    }
    link.ethIp = ip;
    link.ethGw = ethGw;
    link.ethMask = ethMask;
    link.updatedBy = req.body.userId;
    await link.save({ session });
    const allMachines = await Machines.find({
      customerId,
      deviceId,
      isdeleted: false
    })
      .session(session)
      .lean();
    await CotaJob.updateMany(
      { customerId, deviceId, status: 'queued', isdeleted: false },
      {
        $set: {
          status: 'cancelled',
          finishedAt: new Date(),
          'result.ok': false,
          'result.message': 'Superseded by device IP change COTA'
        }
      },
      { session }
    );
    const jobId = await nextJobId('COTA');
    const machinesSnapshot = allMachines.map((m) => ({
      machineId: m.machineId,
      name: m.name || '',
      host: m.comm?.host,
      port: m.comm?.port ?? 502,
      functionBlocks: (m.comm?.functionBlocks || []).map((fb) => ({
        code: fb.code,
        fields: Array.isArray(fb.fields)
          ? fb.fields.map((f) => ({
              fieldName: f.fieldName,
              startAddress: f.startAddress,
              count: f.count,
              logic: f.logic
            }))
          : []
      }))
    }));
    await CotaJob.create(
      [
        {
          jobId,
          customerId,
          deviceId,
          machineIds: allMachines.map((m) => m.machineId),
          machinesSnapshot,
          numMachines: allMachines.length,
          status: 'queued',
          triggeredBy: req.body.userId || null,
          isdeleted: false
        }
      ],
      { session }
    );
    const frequency = link.frequency ?? null;
    const cotaPayload = buildCotaPayload({
      cotaID: jobId,
      deviceType: '1',
      frequency,
      machines: allMachines
    });
    const device = await Devices.findOne({
      deviceId,
      isdeleted: false
    }).lean();
    if (!device || !device.iotdata?.endpoint || !device.iotdata?.thingName) {
      throw new Error('Device IoT data missing (endpoint/thingName).');
    }
    const region = process.env.AWS_REGION;
    const topic = getCmdTopic(device.iotdata);
    await session.commitTransaction();
    session.endSession();
    await publishCota({
      endpoint: device.iotdata.endpoint,
      region,
      thingName: device.iotdata.thingName,
      payload: cotaPayload
    });
    return res.status(200).json({
      status: true,
      message: 'Device IP updated and COTA dispatched.',
      data: {
        ethIp: ip,
        cota: {
          jobId,
          topic
        }
      }
    });
  } catch (err) {
    await session.abortTransaction().catch(() => {});
    session.endSession();
    return next(err);
  }
};

const upsertMachineLotNumber = async (req, res, next) => {
  try {
    const { customerId, machineId, deviceId, lotNumber, userId } = req.body || {};
    if (!customerId || !machineId || !deviceId || !lotNumber) {
      return res.status(constants.HTTPS_BAD_REQUEST).json({
        status: false,
        message: 'customerId, machineId, deviceId and lotNumber are required.'
      });
    }
    const trimmedLot = String(lotNumber).trim();
    if (!trimmedLot) {
      return res.status(constants.HTTPS_BAD_REQUEST).json({
        status: false,
        message: 'lotNumber cannot be empty.'
      });
    }
    const filter = {
      customerId,
      machineId,
      isdeleted: false
    };
    const update = {
      customerId,
      machineId,
      deviceId,
      lotNumber: trimmedLot,
      isdeleted: false,
      updatedBy: userId || null
    };
    const doc = await MachineLotConfig.findOneAndUpdate(
      filter,
      {
        $set: update,
        $setOnInsert: {
          createdBy: userId || null
        }
      },
      {
        new: true,
        upsert: true
      }
    ).lean();
    return res.status(constants.HTTPS_SUCCESS).json({
      status: true,
      message: 'Machine lot number mapping saved.',
      data: doc
    });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(constants.HTTPS_CONFLICT).json({
        status: false,
        message: 'Duplicate lotNumber mapping for this machine.'
      });
    }
    return next(err);
  }
};

export default {
  latestPerMachine: latestPerMachine,
  listByTimeRange: listByTimeRange,
  addmachine: addmachine,
  listMachines: listMachines,
  editMachine: editMachine,
  deleteMachine: deleteMachine,
  getoneMachine: getoneMachine,
  getMachinestats: getMachinestats,
  getlatestCota: getlatestCota,
  updatedCota: updatedCota,
  getCustomerDashboard: getCustomerDashboard,
  listMachinescus: listMachinescus,
  presignFirmware: presignFirmware,
  createFirmwareVersion: createFirmwareVersion,
  pushFota: pushFota,
  updateDeviceStaticIp: updateDeviceStaticIp,
  upsertMachineLotNumber: upsertMachineLotNumber
};
