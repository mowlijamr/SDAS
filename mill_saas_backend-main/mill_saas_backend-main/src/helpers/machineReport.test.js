import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHourlySlots,
  canAccessReportMachine,
  calculateReportRange,
  summarizeHourlyReadings
} from './machineReport.js';
import { createMachineReportPdf } from './machineReportPdf.js';

const timeZone = 'Asia/Kolkata';

test('allows report access only for administrators or explicitly assigned worker machines', () => {
  assert.equal(canAccessReportMachine('MC01', { role: 'admin' }), true);
  assert.equal(canAccessReportMachine('MC01', { role: 'worker', machineIds: ['MC01'] }), true);
  assert.equal(canAccessReportMachine('MC02', { role: 'worker', machineIds: ['MC01'] }), false);
  assert.equal(canAccessReportMachine('MC01', { role: 'worker', machineIds: [] }), false);
});

function epochSeconds(localDateTime) {
  return Math.floor(new Date(localDateTime).getTime() / 1000);
}

test('computes daily and complete previous-month boundaries in customer time', () => {
  const now = new Date('2026-12-01T12:00:00+05:30');
  const today = calculateReportRange({ period: 'today', timeZone, now });
  assert.equal(today.start.toISOString(), '2026-11-30T18:30:00.000Z');
  assert.equal(today.end.toISOString(), now.toISOString());

  const lastMonth = calculateReportRange({ period: 'lastMonth', timeZone, now });
  assert.equal(lastMonth.start.toISOString(), '2026-10-31T18:30:00.000Z');
  assert.equal(lastMonth.end.toISOString(), '2026-11-30T18:29:59.999Z');
});

test('computes selected-day and selected-time report boundaries in customer time', () => {
  const day = calculateReportRange({
    period: 'day',
    date: '2026-11-30',
    timeZone
  });
  assert.equal(day.start.toISOString(), '2026-11-29T18:30:00.000Z');
  assert.equal(day.end.toISOString(), '2026-11-30T18:29:59.999Z');
  assert.equal(buildHourlySlots(day).length, 24);

  const time = calculateReportRange({
    period: 'time',
    date: '2026-11-30',
    fromTime: '10:30',
    toTime: '12:15',
    timeZone
  });
  assert.equal(time.start.toISOString(), '2026-11-30T05:00:00.000Z');
  assert.equal(time.end.toISOString(), '2026-11-30T06:45:59.999Z');
});

test('calculates month halves including leap-year month end', () => {
  const firstHalf = calculateReportRange({ period: 'firstHalf', month: '2', year: '2028', timeZone });
  const secondHalf = calculateReportRange({ period: 'secondHalf', month: '2', year: '2028', timeZone });
  assert.equal(firstHalf.start.toISOString(), '2028-01-31T18:30:00.000Z');
  assert.equal(firstHalf.end.toISOString(), '2028-02-15T18:29:59.999Z');
  assert.equal(secondHalf.start.toISOString(), '2028-02-15T18:30:00.000Z');
  assert.equal(secondHalf.end.toISOString(), '2028-02-29T18:29:59.999Z');
});

test('rejects invalid time zones, dates, and reversed custom ranges', () => {
  assert.throws(() => calculateReportRange({ period: 'today', timeZone: 'Invalid/Zone' }), /time zone/);
  assert.throws(() => calculateReportRange({
    period: 'custom',
    timeZone,
    fromDate: '2026-02-30',
    fromTime: '10:00',
    toDate: '2026-03-01',
    toTime: '10:00'
  }), /valid local date/);
  assert.throws(() => calculateReportRange({
    period: 'custom',
    timeZone,
    fromDate: '2026-03-02',
    fromTime: '10:00',
    toDate: '2026-03-01',
    toTime: '10:00'
  }), /on or after/);
});

test('produces 24 daily rows and calculates per-lot totals from cumulative readings', () => {
  const range = calculateReportRange({
    period: 'today',
    timeZone,
    now: new Date('2026-11-30T21:00:00Z')
  });
  const summary = summarizeHourlyReadings({
    range,
    baselines: [
      { machineId: 'M1', lotNumber: 12, accumulatedWeight: 100 },
      { machineId: 'M1', lotNumber: 13, accumulatedWeight: 20 }
    ],
    readings: [
      { machineId: 'M1', lotNumber: 12, deviceTimestampRaw: epochSeconds('2026-11-30T18:35:00Z'), accumulatedWeight: 105 },
      { machineId: 'M1', lotNumber: 12, deviceTimestampRaw: epochSeconds('2026-11-30T20:10:00Z'), accumulatedWeight: 112 },
      { machineId: 'M1', lotNumber: 13, deviceTimestampRaw: epochSeconds('2026-11-30T19:20:00Z'), accumulatedWeight: 23 },
      { machineId: 'M1', lotNumber: 13, deviceTimestampRaw: epochSeconds('2026-11-30T20:50:00Z'), accumulatedWeight: 28 }
    ]
  });

  assert.equal(summary.rows.length, 24);
  assert.deepEqual(summary.lots, ['12', '13']);
  assert.equal(summary.rows[0].lots['12'], 5);
  assert.equal(summary.rows[0].lots['13'], 3);
  assert.equal(summary.rows[1].lots['12'], 7);
  assert.equal(summary.rows[2].lots['13'], 5);
  assert.equal(summary.rows[1].total, 7);
  assert.equal(summary.total, 20);
  assert.equal(summary.recordCount, 4);
  assert.equal(summary.rows[23].total, 0);
});

test('creates only the selected hour slots for custom ranges and handles empty data', () => {
  const range = calculateReportRange({
    period: 'custom',
    timeZone,
    fromDate: '2026-11-30',
    fromTime: '10:30',
    toDate: '2026-11-30',
    toTime: '12:15'
  });
  assert.equal(range.end.toISOString(), '2026-11-30T06:45:59.999Z');
  const summary = summarizeHourlyReadings({ readings: [], range });
  assert.deepEqual(buildHourlySlots(range).map((slot) => slot.label), [
    '2026-11-30 10',
    '2026-11-30 11',
    '2026-11-30 12'
  ]);
  assert.equal(summary.total, 0);
  assert.equal(summary.recordCount, 0);
  assert.deepEqual(summary.rows.map((row) => row.total), [0, 0, 0]);
});

test('creates a valid hourly PDF for a multi-machine selection', async () => {
  const report = {
    customerName: 'Test customer',
    timeZone,
    from: '2026-11-30T18:30:00.000Z',
    to: '2026-12-01T18:29:59.999Z',
    generatedAt: '2026-12-01T12:00:00.000Z',
    machines: ['MC01', 'MC02'].map((machineId) => ({
      machineId,
      machineName: `Machine ${machineId}`,
      lots: ['101'],
      rows: Array.from({ length: 24 }, (_, hour) => ({
        label: String(hour).padStart(2, '0'),
        lots: { '101': hour === 0 ? 2 : 0 },
        total: hour === 0 ? 2 : 0
      })),
      total: 2,
      recordCount: 1
    }))
  };
  const pdf = await createMachineReportPdf(report);
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.ok(pdf.length > 1000);
});
