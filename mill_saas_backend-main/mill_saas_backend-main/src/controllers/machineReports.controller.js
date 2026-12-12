import Customer from '../models/customer.model.js';
import CustomerUser from '../models/cususer.model.js';
import DeviceData from '../models/MachineReading.js';
import Machines from '../models/machine.model.js';
import {
  canAccessReportMachine,
  calculateReportRange,
  readingTimestampMs,
  summarizeHourlyReadings
} from '../helpers/machineReport.js';
import { createMachineReportPdf } from '../helpers/machineReportPdf.js';

const MAX_MACHINE_COUNT = 100;
const MAX_READING_COUNT = 100000;
const MAX_HOURLY_ROW_COUNT = 100000;
const TIMESTAMP_SECONDS_LIMIT = 100000000000;

async function getCustomerContext(req) {
  const user = await CustomerUser.findOne({
    _id: req.user?.userId,
    isdeleted: false,
    status: 'active'
  }).select({ customerId: 1, role: 1, machineIds: 1 }).lean();
  if (!user) return null;

  const customer = await Customer.findOne({
    _id: user.customerId,
    isdeleted: false,
    status: 'Active'
  }).select({ companyName: 1, reportingTimezone: 1 }).lean();
  if (!customer) return null;

  return {
    customerId: String(user.customerId),
    customerName: customer.companyName,
    timeZone: customer.reportingTimezone || process.env.SDAS_REPORT_TIMEZONE || 'Asia/Kolkata',
    role: user.role,
    machineIds: Array.isArray(user.machineIds) ? user.machineIds.map(String) : []
  };
}

function isAdmin(context) {
  return context.role === 'admin';
}

function parseMachineIds(query, admin) {
  const raw = query.machineIds ?? query.machineId;
  const values = Array.isArray(raw) ? raw : raw == null ? [] : [raw];
  const requested = values.flatMap((value) => String(value).split(','))
    .map((value) => value.trim())
    .filter(Boolean);

  if (requested.length === 1 && requested[0].toLowerCase() === 'all') {
    if (!admin) {
      const error = new Error('Only customer administrators can report on all machines.');
      error.status = 403;
      throw error;
    }
    return ['all'];
  }
  if (!requested.length || requested.some((value) => value.toLowerCase() === 'all')) {
    throw new Error('Select one or more machines.');
  }
  if (requested.length > MAX_MACHINE_COUNT) {
    throw new Error(`Select no more than ${MAX_MACHINE_COUNT} machines per report.`);
  }
  if (new Set(requested).size !== requested.length) {
    throw new Error('Machine selection contains duplicates.');
  }
  if (!admin && requested.length !== 1) {
    const error = new Error('Workers can generate reports for one machine at a time.');
    error.status = 403;
    throw error;
  }
  return requested;
}

function buildTimestampQuery(start, end) {
  const startMs = start.getTime();
  const endMs = end.getTime();
  const startSec = Math.floor(startMs / 1000);
  const endSec = Math.floor(endMs / 1000);
  return {
    $or: [
      { deviceTimestampRaw: { $gte: startSec, $lte: endSec, $lt: TIMESTAMP_SECONDS_LIMIT } },
      { deviceTimestampRaw: { $gte: Math.max(startMs, TIMESTAMP_SECONDS_LIMIT), $lte: endMs } }
    ]
  };
}

function buildBeforeRangeQuery(start) {
  const startMs = start.getTime();
  const startSec = Math.floor(startMs / 1000);
  return {
    $or: [
      { deviceTimestampRaw: { $lt: Math.min(startSec, TIMESTAMP_SECONDS_LIMIT) } },
      { deviceTimestampRaw: { $gte: TIMESTAMP_SECONDS_LIMIT, $lt: startMs } }
    ]
  };
}

function normalizeReading(reading) {
  return {
    machineId: reading.machineId,
    deviceTimestampRaw: reading.deviceTimestampRaw,
    accumulatedWeight: reading.accumulatedWeight,
    lotNumber: reading.lotNumber
  };
}

async function getAvailableRanges(machineIds) {
  if (!machineIds.length) return new Map();
  const ranges = await DeviceData.aggregate([
    {
      $match: {
        machineId: { $in: machineIds },
        deviceTimestampRaw: { $type: 'number' }
      }
    },
    {
      $group: {
        _id: '$machineId',
        from: { $min: '$deviceTimestampRaw' },
        to: { $max: '$deviceTimestampRaw' }
      }
    }
  ]);
  return new Map(ranges.map((range) => [String(range._id), range]));
}

async function getAdminCustomerContext(customerId) {
  const id = String(customerId || '').trim();
  if (!/^[\da-f]{24}$/i.test(id)) return { invalid: true };

  const customer = await Customer.findOne({ _id: id, isdeleted: false })
    .select({ companyName: 1, reportingTimezone: 1 })
    .lean();
  if (!customer) return null;

  return {
    customerId: String(customer._id),
    customerName: customer.companyName,
    timeZone: customer.reportingTimezone || process.env.SDAS_REPORT_TIMEZONE || 'Asia/Kolkata',
    role: 'admin',
    machineIds: []
  };
}

async function getMachinesForContext(context) {
  const machineFilter = {
    customerId: context.customerId,
    isdeleted: false
  };
  if (!isAdmin(context)) machineFilter.machineId = { $in: context.machineIds };
  const machines = await Machines.find(machineFilter)
    .select({ machineId: 1, name: 1, location: 1, unit: 1 })
    .sort({ name: 1, machineId: 1 })
    .lean();
  const ranges = await getAvailableRanges(machines.map((machine) => machine.machineId));
  return machines.map((machine) => {
    const range = ranges.get(machine.machineId);
    const fromMs = range ? readingTimestampMs(range.from) : null;
    const toMs = range ? readingTimestampMs(range.to) : null;
    return {
      machineId: machine.machineId,
      machineName: machine.name,
      location: machine.location || null,
      unit: machine.unit || 'kg',
      availableFrom: fromMs !== null ? new Date(fromMs).toISOString() : null,
      availableTo: toMs !== null ? new Date(toMs).toISOString() : null
    };
  });
}

async function getAdminContextOrRespond(customerId, res) {
  const context = await getAdminCustomerContext(customerId);
  if (context?.invalid) {
    res.status(400).json({ status: false, message: 'A valid customerId is required.' });
    return null;
  }
  if (!context) {
    res.status(404).json({ status: false, message: 'Customer was not found.' });
    return null;
  }
  return context;
}

const listMachines = async (req, res, next) => {
  try {
    const context = await getCustomerContext(req);
    if (!context) {
      return res.status(401).json({ status: false, message: 'Customer account is unavailable.' });
    }

    return res.json({
      status: true,
      data: {
        customerName: context.customerName,
        timeZone: context.timeZone,
        role: context.role,
        machines: await getMachinesForContext(context)
      }
    });
  } catch (error) {
    return next(error);
  }
};

const listAdminMachines = async (req, res, next) => {
  try {
    const context = await getAdminContextOrRespond(req.query.customerId, res);
    if (!context) return;

    return res.json({
      status: true,
      data: {
        customerName: context.customerName,
        timeZone: context.timeZone,
        role: context.role,
        machines: await getMachinesForContext(context)
      }
    });
  } catch (error) {
    return next(error);
  }
};

function reportError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

async function buildReportData(query, context) {
  const period = String(query.period || '');
  if (!isAdmin(context) && !['today', 'lastMonth'].includes(period)) {
    throw reportError(403, 'Workers may generate only Today and Last Month reports.');
  }

  let machineIds;
  try {
    machineIds = parseMachineIds(query, isAdmin(context));
  } catch (error) {
    if (!error.status) error.status = 400;
    throw error;
  }
  if (!isAdmin(context) && machineIds.some(
    (machineId) => !canAccessReportMachine(machineId, context)
  )) {
    throw reportError(403, 'One or more machines are not assigned to this worker.');
  }
  const machines = machineIds[0] === 'all'
    ? await Machines.find({ customerId: context.customerId, isdeleted: false })
      .select({ machineId: 1, name: 1, location: 1, unit: 1 }).sort({ name: 1, machineId: 1 }).lean()
    : await Machines.find({
      customerId: context.customerId,
      isdeleted: false,
      machineId: { $in: machineIds }
    }).select({ machineId: 1, name: 1, location: 1, unit: 1 }).sort({ name: 1, machineId: 1 }).lean();

  if (machines.length !== machineIds.length && machineIds[0] !== 'all') {
    throw reportError(403, 'One or more machines are not authorized for this customer.');
  }
  if (!machines.length) {
    throw reportError(404, 'No authorized machines are available.');
  }

  let range;
  try {
    range = calculateReportRange({
      period,
      date: query.date,
      month: query.month,
      year: query.year,
      fromDate: query.fromDate,
      fromTime: query.fromTime,
      toDate: query.toDate,
      toTime: query.toTime,
      timeZone: context.timeZone
    });
  } catch (error) {
    throw reportError(400, error.message);
  }

  const hourlyRows = Math.floor((range.end.getTime() - range.start.getTime()) / 3600000) + 1;
  if (hourlyRows * machines.length > MAX_HOURLY_ROW_COUNT) {
    throw reportError(413, 'This report contains too many hourly rows. Narrow the date range or select fewer machines.');
  }

  const authorizedMachineIds = machines.map((machine) => machine.machineId);
  const [availableRanges, readingRows, baselineRows] = await Promise.all([
    getAvailableRanges(authorizedMachineIds),
    DeviceData.find({
      machineId: { $in: authorizedMachineIds },
      ...buildTimestampQuery(range.start, range.end)
    }).select({
      machineId: 1,
      deviceTimestampRaw: 1,
      accumulatedWeight: 1,
      lotNumber: 1
    }).sort({ machineId: 1, deviceTimestampRaw: 1, _id: 1 }).limit(MAX_READING_COUNT + 1).lean(),
    DeviceData.aggregate([
      {
        $match: {
          machineId: { $in: authorizedMachineIds },
          ...buildBeforeRangeQuery(range.start)
        }
      },
      { $sort: { machineId: 1, deviceTimestampRaw: -1, _id: -1 } },
      {
        $group: {
          _id: { machineId: '$machineId', lotNumber: '$lotNumber' },
          reading: { $first: '$$ROOT' }
        }
      },
      { $replaceRoot: { newRoot: '$reading' } },
      { $project: { machineId: 1, deviceTimestampRaw: 1, accumulatedWeight: 1, lotNumber: 1 } }
    ])
  ]);

  if (readingRows.length > MAX_READING_COUNT) {
    throw reportError(
      413,
      `This report exceeds ${MAX_READING_COUNT.toLocaleString()} readings. Narrow the date range.`
    );
  }

  const reportMachines = machines.map((machine) => {
    const readings = readingRows
      .filter((reading) => reading.machineId === machine.machineId)
      .map(normalizeReading)
      .sort((left, right) => readingTimestampMs(left.deviceTimestampRaw) - readingTimestampMs(right.deviceTimestampRaw));
    const baselines = baselineRows
      .filter((reading) => reading.machineId === machine.machineId)
      .map(normalizeReading);
    const summary = summarizeHourlyReadings({ readings, baselines, range });
    const available = availableRanges.get(machine.machineId);
    const availableFromMs = available ? readingTimestampMs(available.from) : null;
    const availableToMs = available ? readingTimestampMs(available.to) : null;
    return {
      machineId: machine.machineId,
      machineName: machine.name,
      location: machine.location || null,
      unit: machine.unit || 'kg',
      availableFrom: availableFromMs !== null ? new Date(availableFromMs).toISOString() : null,
      availableTo: availableToMs !== null ? new Date(availableToMs).toISOString() : null,
      ...summary
    };
  });

  return {
    customerName: context.customerName,
    role: context.role,
    timeZone: context.timeZone,
    period: range.period,
    from: range.start.toISOString(),
    to: range.end.toISOString(),
    generatedAt: new Date().toISOString(),
    machines: reportMachines
  };
}

async function generateReportForContext(req, res, next, context, format = 'json') {
  try {
    const report = await buildReportData(req.query, context);
    if (format === 'pdf') {
      const buffer = await createMachineReportPdf(report);
      const dateTag = report.from.slice(0, 10);
      res.set('Content-Type', 'application/pdf');
      res.set('Content-Disposition', `attachment; filename="SDAS_Report_${dateTag}.pdf"`);
      return res.send(buffer);
    }
    return res.json({ status: true, data: report });
  } catch (error) {
    if (error.status) {
      return res.status(error.status).json({ status: false, message: error.message });
    }
    return next(error);
  }
}

const generateReport = async (req, res, next) => {
  try {
    const context = await getCustomerContext(req);
    if (!context) {
      return res.status(401).json({ status: false, message: 'Customer account is unavailable.' });
    }
    return generateReportForContext(req, res, next, context);
  } catch (error) {
    return next(error);
  }
};

const generateAdminReport = async (req, res, next) => {
  try {
    const context = await getAdminContextOrRespond(req.query.customerId, res);
    if (!context) return;
    return generateReportForContext(req, res, next, context);
  } catch (error) {
    return next(error);
  }
};

const generateAdminReportPdf = async (req, res, next) => {
  try {
    const context = await getAdminContextOrRespond(req.query.customerId, res);
    if (!context) return;
    return generateReportForContext(req, res, next, context, 'pdf');
  } catch (error) {
    return next(error);
  }
};

export default { listMachines, generateReport, listAdminMachines, generateAdminReport, generateAdminReportPdf };
