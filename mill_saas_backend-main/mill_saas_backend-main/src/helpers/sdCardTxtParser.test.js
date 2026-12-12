import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { getTxtParserConfig, processTxtStream } from './sdCardTxtParser.js';

const parserConfig = {
  configured: true,
  delimiter: '\t',
  timestampFormat: 'epoch',
  hasHeader: false,
  columns: ['machineId', 'timestamp', 'lotNumber', 'liveWeight', 'accumulatedWeight', 'setValue']
};

test('parses valid rows, keeps missing optional values null, skips malformed/wrong-machine rows and counts duplicates', async () => {
  const first = 'MC00001\t1796120000\tLOT-7\t12.5\t100\t';
  const stream = Readable.from([`${first}\n${first}\nMC00001\tbad\tLOT-8\t2\t4\t1\nMC00002\t1796120001\tLOT-9\t1\t2\t3\nMC00001\t1796120002\tLOT-10\tbad\t4\t1\n`]);
  const records = [];
  const stats = await processTxtStream(stream, {
    config: parserConfig,
    machineId: 'MC00001',
    maxRecords: 100,
    onBatch: async (batch) => records.push(...batch)
  });

  assert.equal(records.length, 1);
  assert.equal(records[0].liveWeight, 12.5);
  assert.equal(records[0].setValue, null);
  assert.equal(records[0].lotNumber, 'LOT-7');
  assert.equal(stats.invalidRecords, 3);
  assert.equal(stats.duplicateRecords, 1);
});

test('parses configurable header columns and day/month timestamps', async () => {
  const stream = Readable.from(['Timestamp|Machine ID|Lot|Live Weight|Accumulated Weight\n30-11-2026 23:59:00|MC00001|L-4|5.2|15.8\n']);
  const records = [];
  const stats = await processTxtStream(stream, {
    config: {
      configured: true,
      delimiter: '|',
      timestampFormat: 'DD-MM-YYYY HH:mm:ss',
      timeZone: 'UTC',
      hasHeader: true,
      columns: []
    },
    machineId: 'MC00001',
    maxRecords: 100,
    onBatch: async (batch) => records.push(...batch)
  });

  assert.equal(stats.parsedRecords, 1);
  assert.equal(records[0].timestamp.getUTCFullYear(), 2026);
  assert.equal(records[0].timestamp.getUTCMonth(), 10);
  assert.equal(records[0].timestamp.getUTCDate(), 30);
  assert.equal(records[0].timestamp.getUTCHours(), 23);
  assert.equal(records[0].timestamp.getUTCMinutes(), 59);
  assert.equal(records[0].accumulatedWeight, 15.8);
});

test('requires explicit TXT parsing configuration and enforces the record limit', async () => {
  assert.equal(getTxtParserConfig({}).configured, false);
  await assert.rejects(
    processTxtStream(Readable.from(['MC00001\t1796120000\tL-1\t1\t2\t3\nMC00001\t1796120001\tL-2\t1\t2\t3\n']), {
      config: parserConfig,
      machineId: 'MC00001',
      maxRecords: 1,
      onBatch: async () => {}
    }),
    /exceeds the configured limit/
  );
});
