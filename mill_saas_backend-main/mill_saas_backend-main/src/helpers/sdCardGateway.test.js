import test from 'node:test';
import assert from 'node:assert/strict';
import { checkGatewayConnection } from './sdCardGateway.js';

const configKeys = [
  'SDCARD_GATEWAY_URL',
  'SDCARD_HEALTH_PATH',
  'SDCARD_DATA_PATH',
  'SDCARD_CONNECTION_TYPE',
  'SDCARD_TIMEOUT_MS',
  'SDCARD_RETRY_COUNT'
];

async function withEnvironment(values, callback) {
  const previous = Object.fromEntries(configKeys.map((key) => [key, process.env[key]]));
  for (const key of configKeys) {
    if (values[key] === undefined) delete process.env[key];
    else process.env[key] = values[key];
  }
  try {
    return await callback();
  } finally {
    for (const key of configKeys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
}

test('reports an unconfigured gateway as offline', async () => {
  await withEnvironment({}, async () => {
    const status = await checkGatewayConnection();
    assert.equal(status.configured, false);
    assert.equal(status.online, false);
    assert.match(status.message, /not configured/);
  });
});

test('reports unreachable Wi-Fi and Ethernet gateways without hiding the network error', async () => {
  for (const connectionType of ['wifi', 'ethernet']) {
    await withEnvironment({
      SDCARD_GATEWAY_URL: 'http://127.0.0.1:1',
      SDCARD_HEALTH_PATH: '/health',
      SDCARD_DATA_PATH: '/export',
      SDCARD_CONNECTION_TYPE: connectionType,
      SDCARD_TIMEOUT_MS: '1000',
      SDCARD_RETRY_COUNT: '0'
    }, async () => {
      const status = await checkGatewayConnection();
      assert.equal(status.connectionType, connectionType);
      assert.equal(status.configured, true);
      assert.equal(status.online, false);
      assert.ok(status.message);
    });
  }
});
