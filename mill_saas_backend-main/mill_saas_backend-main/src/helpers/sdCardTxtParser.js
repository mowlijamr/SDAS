import { createHash } from 'node:crypto';
import { createInterface } from 'node:readline';
import dayjs from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat.js';
import utc from 'dayjs/plugin/utc.js';
import timezone from 'dayjs/plugin/timezone.js';

dayjs.extend(customParseFormat);
dayjs.extend(utc);
dayjs.extend(timezone);

const VALID_COLUMNS = new Set(['machineId', 'timestamp', 'lotNumber', 'liveWeight', 'accumulatedWeight', 'setValue']);
const REQUIRED_COLUMNS = ['machineId', 'timestamp'];
const MEASUREMENT_COLUMNS = ['liveWeight', 'accumulatedWeight', 'setValue'];
const HEADER_ALIASES = new Map([
  ['machineid', 'machineId'],
  ['machine', 'machineId'],
  ['timestamp', 'timestamp'],
  ['datetime', 'timestamp'],
  ['lotnumber', 'lotNumber'],
  ['lot', 'lotNumber'],
  ['liveweight', 'liveWeight'],
  ['accumulatedweight', 'accumulatedWeight'],
  ['setvalue', 'setValue']
]);

export function getTxtParserConfig(env = process.env) {
  const delimiterSetting = env.SDCARD_TXT_DELIMITER;
  const timestampFormat = env.SDCARD_TXT_TIMESTAMP_FORMAT;
  const timeZone = env.SDCARD_TXT_TIMEZONE;
  const hasHeader = String(env.SDCARD_TXT_HAS_HEADER || '').toLowerCase() === 'true';
  const columns = String(env.SDCARD_TXT_COLUMNS || '')
    .split(',')
    .map((column) => column.trim())
    .filter(Boolean);
  const delimiter = delimiterSetting === '\\t' ? '\t' : delimiterSetting;
  const formatConfigured = Boolean(delimiter && timestampFormat && (timestampFormat === 'ISO' || timestampFormat === 'epoch' || timeZone) && (hasHeader || columns.length));

  if (!formatConfigured) {
    return {
      configured: false,
      message: 'TXT format is not configured. Set delimiter, timestamp format, timezone for local timestamps, and column mapping or header mode.'
    };
  }
  if (delimiter.length !== 1) {
    return { configured: false, message: 'SDCARD_TXT_DELIMITER must be a single character (or \\t).' };
  }
  if (columns.some((column) => !VALID_COLUMNS.has(column))) {
    return { configured: false, message: 'SDCARD_TXT_COLUMNS contains an unsupported field name.' };
  }
  if (!hasHeader && (REQUIRED_COLUMNS.some((column) => !columns.includes(column)) || !MEASUREMENT_COLUMNS.some((column) => columns.includes(column)))) {
    return { configured: false, message: 'The TXT column mapping must include machineId, timestamp, and at least one reading field.' };
  }
  if (timeZone) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone }).format(new Date());
    } catch {
      return { configured: false, message: 'SDCARD_TXT_TIMEZONE must be a valid IANA timezone.' };
    }
  }
  return { configured: true, delimiter, timestampFormat, timeZone, hasHeader, columns };
}

function splitDelimitedLine(line, delimiter) {
  const values = [];
  let value = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const character = line[i];
    if (character === '"') {
      if (quoted && line[i + 1] === '"') {
        value += '"';
        i += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === delimiter && !quoted) {
      values.push(value.trim());
      value = '';
    } else {
      value += character;
    }
  }
  if (quoted) throw new Error('Unclosed quoted field');
  values.push(value.trim());
  return values;
}

function normalizeHeader(header) {
  const key = header.toLowerCase().replace(/[^a-z0-9]/g, '');
  return HEADER_ALIASES.get(key) || null;
}

function parseTimestamp(value, format, timeZone) {
  if (!value) return null;
  if (format === 'epoch') {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return null;
    const milliseconds = Math.abs(numeric) < 100000000000 ? numeric * 1000 : numeric;
    const date = new Date(milliseconds);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (format === 'ISO') {
    const hasOffset = /(?:Z|[+-]\d{2}:\d{2})$/i.test(value);
    if (!hasOffset && !timeZone) return null;
    if (timeZone && !hasOffset) {
      const zoned = dayjs.tz(value, timeZone);
      return zoned.isValid() ? zoned.toDate() : null;
    }
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const parsed = dayjs.tz(value, format, timeZone);
  return parsed.isValid() ? parsed.toDate() : null;
}

function parseNumber(value) {
  if (value === undefined || value === null || value.trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function parseRecord(line, columns, config, expectedMachineId) {
  const values = splitDelimitedLine(line, config.delimiter);
  if (values.length !== columns.length) return null;
  const row = Object.fromEntries(columns.map((column, index) => [column, values[index]]));
  const machineId = String(row.machineId || '').trim();
  const timestamp = parseTimestamp(row.timestamp, config.timestampFormat, config.timeZone);
  if (!machineId || machineId !== expectedMachineId || !timestamp) return null;

  const liveWeight = parseNumber(row.liveWeight);
  const accumulatedWeight = parseNumber(row.accumulatedWeight);
  const setValue = parseNumber(row.setValue);
  if (liveWeight === undefined || accumulatedWeight === undefined || setValue === undefined) return null;
  if (MEASUREMENT_COLUMNS.every((column) => row[column] === undefined || row[column].trim() === '')) return null;

  const record = {
    machineId,
    timestamp,
    lotNumber: row.lotNumber?.trim() || null,
    liveWeight,
    accumulatedWeight,
    setValue
  };
  record.recordHash = createHash('sha256').update(JSON.stringify(record)).digest('hex');
  return record;
}

export async function processTxtStream(stream, { config, machineId, maxRecords, onBatch, batchSize = 500 }) {
  if (!config?.configured) throw new Error(config?.message || 'TXT parser is not configured.');

  const reader = createInterface({ input: stream, crlfDelay: Infinity });
  let columns = config.columns;
  let lineNumber = 0;
  let headerProcessed = false;
  let parsedRecords = 0;
  let invalidRecords = 0;
  let duplicateRecords = 0;
  const seenHashes = new Set();
  let batch = [];

  for await (const rawLine of reader) {
    lineNumber += 1;
    const line = rawLine.replace(/^\uFEFF/, '');
    if (!line.trim()) continue;

    if (config.hasHeader && !headerProcessed) {
      headerProcessed = true;
      columns = splitDelimitedLine(line, config.delimiter).map(normalizeHeader);
      if (columns.some((column) => !column) || REQUIRED_COLUMNS.some((column) => !columns.includes(column)) || !MEASUREMENT_COLUMNS.some((column) => columns.includes(column))) {
        throw new Error('TXT header is missing required machine, timestamp, or reading columns.');
      }
      if (new Set(columns).size !== columns.length) throw new Error('TXT header contains duplicate field names.');
      continue;
    }

    if (parsedRecords >= maxRecords) throw new Error(`TXT file exceeds the configured limit of ${maxRecords} records.`);
    let record;
    try {
      record = parseRecord(line, columns, config, machineId);
    } catch {
      record = null;
    }
    if (!record) {
      invalidRecords += 1;
      continue;
    }
    if (seenHashes.has(record.recordHash)) {
      duplicateRecords += 1;
      continue;
    }
    seenHashes.add(record.recordHash);
    batch.push(record);
    parsedRecords += 1;

    if (batch.length >= batchSize) {
      await onBatch(batch);
      batch = [];
    }
  }

  if (config.hasHeader && !headerProcessed) throw new Error('TXT file is empty; expected a header row.');
  if (batch.length) await onBatch(batch);
  return { parsedRecords, invalidRecords, duplicateRecords };
}
