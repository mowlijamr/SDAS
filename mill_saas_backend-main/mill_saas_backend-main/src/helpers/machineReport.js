import dayjs from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat.js';
import utc from 'dayjs/plugin/utc.js';
import timezone from 'dayjs/plugin/timezone.js';

dayjs.extend(customParseFormat);
dayjs.extend(utc);
dayjs.extend(timezone);

const DATE_FORMAT = 'YYYY-MM-DD';
const TIME_FORMAT = 'HH:mm';
const DATE_TIME_FORMAT = `${DATE_FORMAT} ${TIME_FORMAT}`;
const DAILY_PERIODS = new Set(['today', 'day']);
const PERIODS = new Set(['today', 'day', 'time', 'lastMonth', 'month', 'firstHalf', 'secondHalf', 'custom']);

export function isValidTimeZone(timeZone) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function canAccessReportMachine(machineId, { role, machineIds = [] } = {}) {
  if (role === 'admin') return true;
  return Array.isArray(machineIds) &&
    machineIds.some((assignedMachineId) => String(assignedMachineId) === String(machineId));
}

function parseMonthYear(month, year) {
  const parsedMonth = Number(month);
  const parsedYear = Number(year);
  if (!Number.isInteger(parsedMonth) || parsedMonth < 1 || parsedMonth > 12) {
    throw new Error('month must be an integer from 1 to 12.');
  }
  if (!Number.isInteger(parsedYear) || parsedYear < 2000 || parsedYear > 2100) {
    throw new Error('year must be an integer from 2000 to 2100.');
  }
  return { month: parsedMonth, year: parsedYear };
}

function parseLocalDateTime(date, time, timeZone, field) {
  const value = dayjs.tz(`${date} ${time}`, DATE_TIME_FORMAT, timeZone);
  if (!value.isValid() || value.format(DATE_TIME_FORMAT) !== `${date} ${time}`) {
    throw new Error(`${field} must be a valid local date and time.`);
  }
  return value;
}

export function calculateReportRange(options) {
  const period = String(options.period || '');
  const timeZone = String(options.timeZone || '');
  if (!PERIODS.has(period)) throw new Error('Unsupported report period.');
  if (!isValidTimeZone(timeZone)) throw new Error('A valid customer time zone is required.');

  const now = dayjs(options.now || new Date()).tz(timeZone);
  let start;
  let end;

  if (period === 'today') {
    start = now.startOf('day');
    end = now;
  } else if (period === 'day') {
    start = parseLocalDateTime(options.date, '00:00', timeZone, 'date');
    end = parseLocalDateTime(options.date, '23:59', timeZone, 'date')
      .add(1, 'minute')
      .subtract(1, 'millisecond');
  } else if (period === 'time') {
    start = parseLocalDateTime(options.date, options.fromTime, timeZone, 'from');
    end = parseLocalDateTime(options.date, options.toTime, timeZone, 'to')
      .add(1, 'minute')
      .subtract(1, 'millisecond');
    if (end.isBefore(start)) throw new Error('to must be on or after from.');
  } else if (period === 'lastMonth') {
    start = now.startOf('month').subtract(1, 'month');
    end = now.startOf('month').subtract(1, 'millisecond');
  } else if (period === 'month' || period === 'firstHalf' || period === 'secondHalf') {
    const { month, year } = parseMonthYear(options.month, options.year);
    start = dayjs.tz(`${year}-${String(month).padStart(2, '0')}-01 00:00`, DATE_TIME_FORMAT, timeZone);
    if (period === 'firstHalf') {
      end = start.date(15).endOf('day');
    } else if (period === 'secondHalf') {
      start = start.date(16);
      end = start.add(1, 'month').startOf('month').subtract(1, 'millisecond');
    } else {
      end = start.add(1, 'month').startOf('month').subtract(1, 'millisecond');
    }
  } else {
    start = parseLocalDateTime(options.fromDate, options.fromTime, timeZone, 'from');
    end = parseLocalDateTime(options.toDate, options.toTime, timeZone, 'to')
      .add(1, 'minute')
      .subtract(1, 'millisecond');
    if (end.isBefore(start)) throw new Error('to must be on or after from.');
  }

  return {
    period,
    timeZone,
    start: start.toDate(),
    end: end.toDate()
  };
}

export function readingTimestampMs(value) {
  if (value === null || value === undefined || value === '') return null;
  const timestamp = Number(value);
  if (!Number.isFinite(timestamp)) return null;
  const milliseconds = Math.abs(timestamp) < 100000000000 ? timestamp * 1000 : timestamp;
  return Number.isFinite(new Date(milliseconds).getTime()) ? milliseconds : null;
}

function getHourKey(timestampMs, timeZone) {
  return dayjs(timestampMs).tz(timeZone).format('YYYY-MM-DD HH');
}

function getHourLabel(hourKey, period) {
  const [date, hour] = hourKey.split(' ');
  return DAILY_PERIODS.has(period) ? hour : `${date} ${hour}`;
}

export function buildHourlySlots(range) {
  const start = dayjs(range.start).tz(range.timeZone);
  const end = dayjs(range.end).tz(range.timeZone);
  let cursor = DAILY_PERIODS.has(range.period)
    ? start.startOf('day')
    : start.startOf('hour');
  const finalHour = DAILY_PERIODS.has(range.period)
    ? start.endOf('day').startOf('hour')
    : end.startOf('hour');
  const slots = [];

  while (cursor.isBefore(finalHour) || cursor.isSame(finalHour)) {
    const key = cursor.format('YYYY-MM-DD HH');
    slots.push({ key, label: getHourLabel(key, range.period) });
    cursor = cursor.add(1, 'hour');
  }
  return slots;
}

export function summarizeHourlyReadings({ readings, baselines = [], range }) {
  const previousByLot = new Map();
  const lotLabels = new Set();
  const buckets = new Map(buildHourlySlots(range).map((slot) => [
    slot.key,
    { label: slot.label, lots: new Map() }
  ]));

  for (const baseline of baselines) {
    const lot = baseline.lotNumber == null ? 'Production' : String(baseline.lotNumber);
    const value = Number(baseline.accumulatedWeight);
    if (Number.isFinite(value)) previousByLot.set(`${baseline.machineId || ''}||${lot}`, value);
  }

  let recordCount = 0;
  for (const reading of readings) {
    const timestampMs = readingTimestampMs(reading.deviceTimestampRaw);
    const accumulated = Number(reading.accumulatedWeight);
    if (timestampMs === null || !Number.isFinite(accumulated)) continue;
    if (timestampMs < range.start.getTime() || timestampMs > range.end.getTime()) continue;

    const lot = reading.lotNumber == null ? 'Production' : String(reading.lotNumber);
    const readingKey = `${reading.machineId || ''}||${lot}`;
    const previous = previousByLot.get(readingKey);
    const production = previous === undefined
      ? 0
      : accumulated >= previous ? accumulated - previous : Math.max(0, accumulated);
    previousByLot.set(readingKey, accumulated);
    lotLabels.add(lot);
    recordCount += 1;

    const bucket = buckets.get(getHourKey(timestampMs, range.timeZone));
    if (bucket) bucket.lots.set(lot, (bucket.lots.get(lot) || 0) + production);
  }

  const lots = Array.from(lotLabels).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  if (!lots.length) lots.push('Production');
  const rows = Array.from(buckets.values()).map((bucket) => {
    const values = Object.fromEntries(lots.map((lot) => [lot, bucket.lots.get(lot) || 0]));
    const total = lots.reduce((sum, lot) => sum + values[lot], 0);
    return { label: bucket.label, lots: values, total };
  });

  return {
    lots,
    rows,
    total: rows.reduce((sum, row) => sum + row.total, 0),
    recordCount
  };
}
