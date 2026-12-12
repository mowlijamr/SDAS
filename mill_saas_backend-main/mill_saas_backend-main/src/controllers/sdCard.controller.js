import Customer from '../models/customer.model.js';
import CustomerUser from '../models/cususer.model.js';
import Machines from '../models/machine.model.js';
import SdCardReading from '../models/SdCardReading.js';
import { getGatewayStatusConfig, checkGatewayConnection, openTxtExport } from '../helpers/sdCardGateway.js';
import { getTxtParserConfig, processTxtStream } from '../helpers/sdCardTxtParser.js';

const MAX_RETURNED_RECORDS = 50000;

async function getAccountContext(req) {
  const user = await CustomerUser.findOne({ _id: req.user.userId, isdeleted: false }).select('customerId role status').lean();
  if (!user || user.status !== 'active') {
    const error = new Error('Active customer account is required.');
    error.status = 403;
    throw error;
  }
  const customer = await Customer.findOne({ _id: user.customerId, isdeleted: false }).select('companyName status').lean();
  if (!customer || customer.status !== 'Active') {
    const error = new Error('Customer account is unavailable.');
    error.status = 403;
    throw error;
  }
  return { customerId: String(user.customerId), role: user.role || 'worker', customerName: customer.companyName };
}

function parseDateRange(query) {
  const from = new Date(String(query.from || ''));
  const to = new Date(String(query.to || ''));
  if (!query.from || !query.to || Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    const error = new Error('Valid from and to date/time values are required.');
    error.status = 400;
    throw error;
  }
  if (from > to) {
    const error = new Error('From date/time must be before or equal to To date/time.');
    error.status = 400;
    throw error;
  }
  return { from, to };
}

const listMachines = async (req, res, next) => {
  try {
    const { customerId } = await getAccountContext(req);
    const machines = await Machines.find({ customerId, isdeleted: false, status: { $ne: 'Inactive' } })
      .select('machineId name location deviceId')
      .sort({ name: 1, machineId: 1 })
      .lean();
    return res.json({ status: true, data: machines });
  } catch (error) {
    return next(error);
  }
};

const connectionStatus = async (req, res, next) => {
  try {
    const { customerId } = await getAccountContext(req);
    const [gateway, cachedRecords] = await Promise.all([
      checkGatewayConnection(),
      SdCardReading.countDocuments({ customerId })
    ]);
    const parser = getTxtParserConfig();
    return res.json({
      status: true,
      connection: {
        online: gateway.online,
        configured: gateway.configured,
        connectionType: gateway.connectionType,
        message: gateway.message,
        parserConfigured: parser.configured,
        parserMessage: parser.configured ? null : parser.message,
        cachedRecords
      }
    });
  } catch (error) {
    return next(error);
  }
};

const listRecords = async (req, res, next) => {
  try {
    const account = await getAccountContext(req);
    const { from, to } = parseDateRange(req.query);
    const requestedMachineId = String(req.query.machineId || '').trim();
    if (!requestedMachineId) {
      return res.status(400).json({ status: false, message: 'machineId is required.' });
    }

    const machineFilter = { customerId: account.customerId, isdeleted: false };
    if (requestedMachineId === 'all') {
      if (account.role !== 'admin') {
        return res.status(403).json({ status: false, message: 'All-machine reports are available to customer administrators only.' });
      }
    } else {
      machineFilter.machineId = requestedMachineId;
    }
    const machines = await Machines.find(machineFilter).select('machineId name location deviceId').sort({ name: 1 }).lean();
    if (requestedMachineId !== 'all' && !machines.length) {
      return res.status(404).json({ status: false, message: 'Machine not found for this customer.' });
    }

    const gatewayConfig = getGatewayStatusConfig();
    const parserConfig = getTxtParserConfig();
    const machineIds = machines.map((machine) => machine.machineId);
    let importedRecords = 0;
    let invalidRecords = 0;
    let duplicateRecords = 0;
    let gatewayOnline = false;
    let warning = null;

    if (gatewayConfig.configured && parserConfig.configured) {
      for (const machineId of machineIds) {
        try {
          const { stream, sourceFile } = await openTxtExport({ machineId, from, to });
          gatewayOnline = true;
          const stats = await processTxtStream(stream, {
            config: parserConfig,
            machineId,
            maxRecords: Math.min(1000000, Math.max(1000, Number(process.env.SDCARD_MAX_RECORDS) || 500000)),
            onBatch: async (records) => {
              const operations = records.map((record) => ({
                updateOne: {
                  filter: { customerId: account.customerId, machineId, recordHash: record.recordHash },
                  update: {
                    $setOnInsert: {
                      ...record,
                      customerId: account.customerId,
                      sourceFile
                    }
                  },
                  upsert: true
                }
              }));
              const result = await SdCardReading.bulkWrite(operations, { ordered: false });
              importedRecords += result.upsertedCount || 0;
              duplicateRecords += result.matchedCount || 0;
            }
          });
          invalidRecords += stats.invalidRecords;
          duplicateRecords += stats.duplicateRecords;
        } catch (error) {
          warning = `Could not retrieve or parse SD Card data: ${error.message}`;
          break;
        }
      }
    } else {
      warning = !gatewayConfig.configured ? gatewayConfig.message : parserConfig.message;
    }

    const filter = {
      customerId: account.customerId,
      machineId: { $in: machineIds },
      timestamp: { $gte: from, $lte: to }
    };
    const [records, total] = await Promise.all([
      SdCardReading.find(filter).sort({ timestamp: 1, machineId: 1 }).limit(MAX_RETURNED_RECORDS + 1).lean(),
      SdCardReading.countDocuments(filter)
    ]);
    const truncated = records.length > MAX_RETURNED_RECORDS;
    const rows = records.slice(0, MAX_RETURNED_RECORDS);

    return res.json({
      status: true,
      data: rows,
      meta: {
        customerName: account.customerName,
        machines,
        from: from.toISOString(),
        to: to.toISOString(),
        totalRecords: total,
        returnedRecords: rows.length,
        importedRecords,
        invalidRecords,
        duplicateRecords,
        truncated,
        connectionOnline: gatewayOnline,
        cached: importedRecords === 0 && rows.length > 0,
        warning
      }
    });
  } catch (error) {
    return next(error);
  }
};

export default { listMachines, connectionStatus, listRecords };
