import 'dotenv/config';
import cron from 'node-cron';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import formData from 'form-data';
import Mailgun from 'mailgun.js';
import DeviceData from '../models/MachineReading.js';
import Machines from '../models/machine.model.js';
import Customer from '../models/customer.model.js';
import logger from '../helpers/logger.js';

const mailgun = new Mailgun(formData);
const MAILGUN_API_BASE = process.env.MAILGUN_API_BASE || 'https://api.eu.mailgun.net';
const mg = process.env.MAILGUN_API_KEY
  ? mailgun.client({
      username: 'api',
      key: process.env.MAILGUN_API_KEY,
      url: MAILGUN_API_BASE
    })
  : null;
const MAILGUN_DOMAIN = process.env.MAILGUN_DOMAIN || '';
const MAILGUN_FROM = process.env.MAILGUN_FROM;
if (!process.env.MAILGUN_API_KEY || !MAILGUN_DOMAIN) {
  logger.warn('MAILGUN_API_KEY or MAILGUN_DOMAIN not set – email sending will fail.');
}

function safeNum(v) {
  const n = typeof v === 'string' ? Number(v) : v;
  return Number.isFinite(n) ? n : 0;
}

function getYesterdayRange() {
  const now = new Date();
  const start = new Date(now);
  start.setDate(now.getDate() - 1);
  start.setHours(0, 0, 0, 0);
  const end = new Date(now);
  end.setDate(now.getDate() - 1);
  end.setHours(23, 59, 59, 999);
  const startSec = Math.floor(start.getTime() / 1000);
  const endSec = Math.floor(end.getTime() / 1000);
  return { start, end, startSec, endSec };
}

function formatToMinute(d) {
  return d.toLocaleString([], {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}

async function fetchActiveTenants() {
  return Customer.find({ isdeleted: false, status: 'Active' })
    .select({
      _id: 1,
      companyName: 1,
      email: 1,
      phone: 1
    })
    .lean();
}

async function fetchMachinesForTenant(customerId) {
  const rows = await Machines.find({
    isdeleted: false,
    customerId
  })
    .select({ machineId: 1 })
    .lean();

  return rows.map((r) => (r.machineId || '').trim()).filter(Boolean);
}

async function fetchReadingsForTenantDay(machineIds, startSec, endSec) {
  if (!machineIds.length) return [];
  const CHUNK_SIZE = 50;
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
  const sortSpec = { deviceTimestampRaw: 1, _id: 1 };
  let data = [];
  if (machineIds.length <= CHUNK_SIZE) {
    data = await DeviceData.find({
      machineId: { $in: machineIds },
      deviceTimestampRaw: { $gte: startSec, $lte: endSec }
    })
      .select(projection)
      .sort(sortSpec)
      .populate({
        path: 'machineId',
        model: 'machine',
        localField: 'machineId',
        foreignField: 'machineId',
        justOne: true,
        select: '_id machineId name location'
      })
      .lean({ getters: false, virtuals: false });
  } else {
    const chunks = [];
    for (let i = 0; i < machineIds.length; i += CHUNK_SIZE) {
      chunks.push(machineIds.slice(i, i + CHUNK_SIZE));
    }
    const parts = await Promise.all(
      chunks.map((ids) =>
        DeviceData.find({
          machineId: { $in: ids },
          deviceTimestampRaw: { $gte: startSec, $lte: endSec }
        })
          .select(projection)
          .sort(sortSpec)
          .lean({ getters: false, virtuals: false })
      )
    );
    data = parts.flat();
  }
  return data;
}

function buildHourlyMatrix(rows, machineIds) {
  const labels = Array.from({ length: 24 }, (_, h) => h.toString().padStart(2, '0'));
  const keyHourMap = new Map();

  for (const r of rows) {
    const ts = Number(r.deviceTimestampRaw);
    if (!Number.isFinite(ts)) continue;
    const d = new Date(ts * 1000);
    const hour = d.getHours();
    if (hour < 0 || hour > 23) continue;
    const machineId = String(r.machineId.name || '').trim() || 'Unknown';
    let lot = r.lotNumber;
    if (lot === undefined || lot === null || Number.isNaN(lot)) {
      lot = 'Unknown';
    }
    const key = `${machineId} / Lot ${lot}`;

    let hourMap = keyHourMap.get(key);
    if (!hourMap) {
      hourMap = new Map();
      keyHourMap.set(key, hourMap);
    }

    const acc = safeNum(r.accumulatedWeight);
    if (!hourMap.has(hour)) {
      hourMap.set(hour, { first: acc, last: acc });
    } else {
      const entry = hourMap.get(hour);
      entry.last = acc;
    }
  }
  const machineCols = Array.from(keyHourMap.keys()).sort();
  const dataArrays = machineCols.map((key) => {
    const hourMap = keyHourMap.get(key);
    const arr = Array(24).fill(0);

    if (hourMap) {
      for (const [hour, { first, last }] of hourMap.entries()) {
        const delta = Math.max(0, safeNum(last) - safeNum(first));
        arr[hour] = Number(delta.toFixed(2));
      }
    }

    return arr;
  });

  return { labels, machineCols, dataArrays };
}

function buildHourlyTable(labels, machineCols, dataArrays) {
  const headers = ['Hour', ...machineCols, 'Total'];

  const body = [];
  const perMachineTotals = machineCols.map(() => 0);

  for (let i = 0; i < labels.length; i++) {
    const rowValues = [];
    let rowTotal = 0;

    dataArrays.forEach((arr, colIdx) => {
      const v = safeNum(arr[i]);
      rowValues.push(v);
      rowTotal += v;
      perMachineTotals[colIdx] += v;
    });
    const formattedRow = [labels[i], ...rowValues.map((v) => Number(v.toFixed(2))), Number(rowTotal.toFixed(2))];

    body.push(formattedRow);
  }

  const grandTotal = perMachineTotals.reduce((a, b) => a + b, 0);

  const totalsRow = ['TOTAL', ...perMachineTotals.map((v) => Number(v.toFixed(2))), Number(grandTotal.toFixed(2))];

  return { headers, body, totalsRow };
}

function buildPdfBuffer({ customerName, rangeStart, rangeEnd, headers, body, totalsRow, unit }) {
  const doc = new jsPDF({ orientation: 'p', unit: 'pt', format: 'a4' });
  const marginX = 36;
  const dateStr = rangeStart.toLocaleDateString(undefined, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  });
  const rangeText = `${dateStr}, 00:00 – ${dateStr}, 23:59`;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('Report — Hourly Summary', marginX, 40);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Customer: ${customerName || '—'}`, marginX, 58);
  doc.text(`Range: ${rangeText}`, marginX, 72);
  doc.text(`Unit: ${unit}`, marginX, 86);
  autoTable(doc, {
    head: [headers],
    body,
    foot: [totalsRow],
    startY: 100,
    styles: {
      fontSize: 9,
      cellPadding: 4,
      halign: 'center',
      valign: 'middle'
    },
    headStyles: {
      fillColor: [0, 0, 0],
      textColor: [255, 255, 255],
      halign: 'center'
    },
    footStyles: {
      fillColor: [0, 0, 0],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center'
    },
    theme: 'grid'
  });
  const arrayBuf = doc.output('arraybuffer');
  return Buffer.from(arrayBuf);
}

async function sendMailgunReport({ customer, pdfBuffer, date, unit }) {
  if (!mg) {
    logger.warn('MAILGUN_API_KEY not configured – skipping report email');
    return;
  }
  const dateStr = date.toISOString().slice(0, 10);
  const name = customer.name || customer.companyName || 'Customer';
  const subject = `Daily Report – ${name} – ${dateStr}`;
  let recipients = [];
  if (Array.isArray(customer.reportEmails) && customer.reportEmails.length) {
    recipients = customer.reportEmails.filter(Boolean);
  } else if (customer.reportEmails && typeof customer.reportEmails === 'string') {
    recipients = customer.reportEmails
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  } else if (customer.email) {
    recipients = [customer.email];
  }
  if (!recipients.length) {
    logger.warn({ customerId: customer.customerId }, 'No report email configured – skipping email');
    return;
  }
  const attachmentName = `report_hourly_${dateStr}.pdf`;
  await mg.messages.create(MAILGUN_DOMAIN, {
    from: MAILGUN_FROM,
    to: recipients,
    subject,
    text: `Attached is your daily summary report for ${dateStr} (${unit}).`,
    attachment: [
      {
        filename: attachmentName,
        data: pdfBuffer
      }
    ]
  });
  logger.info({ customerId: customer.customerId, recipients }, 'Daily report email sent');
}

async function runDailyReportsOnce() {
  const { start, end, startSec, endSec } = getYesterdayRange();
  const unit = 'Kgs';

  logger.info(
    {
      start: formatToMinute(start),
      end: formatToMinute(end)
    },
    'Starting daily report run'
  );
  const tenants = await fetchActiveTenants();
  if (!tenants.length) {
    logger.info('No active tenants found. Nothing to do.');
    return;
  }
  for (const t of tenants) {
    try {
      const customerId = String(t._id || '').trim();
      if (!customerId) {
        logger.warn({ tenantId: t._id }, 'Tenant has no customerId – skipping');
        continue;
      }
      const machineIds = await fetchMachinesForTenant(customerId);
      if (!machineIds.length) {
        logger.info({ customerId }, 'No machines for tenant – skipping');
        continue;
      }
      const rows = await fetchReadingsForTenantDay(machineIds, startSec, endSec);
      if (!rows.length) {
        logger.info({ customerId }, 'No readings for tenant on the day – skipping email');
        continue;
      }
      const { labels, machineCols, dataArrays } = buildHourlyMatrix(rows, machineIds);
      const { headers, body, totalsRow } = buildHourlyTable(labels, machineCols, dataArrays);
      const pdfBuffer = buildPdfBuffer({
        customerName: t.companyName,
        rangeStart: start,
        rangeEnd: end,
        headers,
        body,
        totalsRow,
        unit
      });
      await sendMailgunReport({
        customer: t,
        pdfBuffer,
        date: start,
        unit
      });
    } catch (err) {
      logger.error({ err, customerId: t.customerId }, 'Daily report generation failed for tenant');
    }
  }
  logger.info('Daily report run completed');
}

let cronRunning = false;

export function initReportCron() {
  cron.schedule(
    '15 0 * * *',
    async () => {
      logger.info('CRON: daily-report tick started');

      if (cronRunning) {
        logger.warn('Previous daily report run is still executing – skipping this tick');
        return;
      }
      cronRunning = true;
      try {
        await runDailyReportsOnce();
      } catch (err) {
        console.log('cron Err ', err);
        logger.error({ err }, 'Top-level error in daily report run');
      } finally {
        cronRunning = false;
      }
    },
    {
      timezone: 'Asia/Kolkata'
    }
  );
  logger.info(`Cron scheduled for daily reports`);
}
