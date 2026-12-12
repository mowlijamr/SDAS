import { Readable } from 'node:stream';

const timeoutMs = () => Math.min(30000, Math.max(1000, Number(process.env.SDCARD_TIMEOUT_MS) || 5000));
const maxBytes = () => Math.min(100 * 1024 * 1024, Math.max(1024, Number(process.env.SDCARD_MAX_FILE_BYTES) || 20 * 1024 * 1024));

function getGatewaySettings() {
  const base = process.env.SDCARD_GATEWAY_URL;
  const dataPath = process.env.SDCARD_DATA_PATH;
  const healthPath = process.env.SDCARD_HEALTH_PATH;
  if (!base || !dataPath || !healthPath) return null;

  let baseUrl;
  try {
    baseUrl = new URL(base);
  } catch {
    throw new Error('SDCARD_GATEWAY_URL must be an absolute URL.');
  }
  if (!['http:', 'https:'].includes(baseUrl.protocol) || baseUrl.username || baseUrl.password) {
    throw new Error('SDCARD_GATEWAY_URL must use HTTP(S) and must not contain embedded credentials.');
  }
  if (!dataPath.startsWith('/') || !healthPath.startsWith('/')) {
    throw new Error('SDCARD_DATA_PATH and SDCARD_HEALTH_PATH must be absolute URL paths.');
  }
  return { baseUrl, dataPath, healthPath };
}

export function getGatewayStatusConfig() {
  const connectionType = ['wifi', 'ethernet'].includes(String(process.env.SDCARD_CONNECTION_TYPE || '').toLowerCase())
    ? String(process.env.SDCARD_CONNECTION_TYPE).toLowerCase()
    : 'unknown';
  const settings = getGatewaySettings();
  return {
    configured: Boolean(settings),
    connectionType,
    timeoutMs: timeoutMs(),
    message: settings ? null : 'SD Card gateway is not configured. Configure the LAN/Wi-Fi gateway URL and health/data paths.'
  };
}

async function requestWithRetry(url, options = {}) {
  const retries = Math.min(5, Math.max(0, Number(process.env.SDCARD_RETRY_COUNT) || 2));
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const headers = { Accept: 'text/plain, application/octet-stream', ...options.headers };
      if (process.env.SDCARD_GATEWAY_TOKEN) headers.Authorization = `Bearer ${process.env.SDCARD_GATEWAY_TOKEN}`;
      const response = await fetch(url, {
        ...options,
        headers,
        signal: AbortSignal.timeout(timeoutMs())
      });
      if (response.ok) return response;
      if (response.status < 500 && response.status !== 429) {
        const error = new Error(`Gateway returned HTTP ${response.status}.`);
        error.retryable = false;
        throw error;
      }
      lastError = new Error(`Gateway returned HTTP ${response.status}.`);
    } catch (error) {
      lastError = error.name === 'TimeoutError' || error.name === 'AbortError'
        ? new Error(`Gateway request timed out after ${timeoutMs()} ms.`)
        : error;
      if (error.retryable === false) break;
    }
    if (attempt < retries) await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
  }
  throw lastError || new Error('Gateway is unreachable.');
}

export async function checkGatewayConnection() {
  const config = getGatewayStatusConfig();
  if (!config.configured) return { ...config, online: false };
  const settings = getGatewaySettings();
  try {
    const url = new URL(settings.healthPath, settings.baseUrl);
    const response = await requestWithRetry(url);
    await response.body?.cancel();
    return { ...config, online: true, message: 'SD Card gateway is reachable.' };
  } catch (error) {
    return { ...config, online: false, message: error.message };
  }
}

export async function openTxtExport({ machineId, from, to }) {
  const settings = getGatewaySettings();
  if (!settings) throw new Error('SD Card gateway is not configured.');

  const url = new URL(settings.dataPath, settings.baseUrl);
  url.searchParams.set('machineId', machineId);
  url.searchParams.set('from', from.toISOString());
  url.searchParams.set('to', to.toISOString());
  const response = await requestWithRetry(url);
  const contentLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > maxBytes()) {
    await response.body?.cancel();
    throw new Error(`Gateway TXT file exceeds the configured size limit (${maxBytes()} bytes).`);
  }
  if (!response.body) throw new Error('Gateway returned an empty response body.');

  let receivedBytes = 0;
  const limitedStream = Readable.from(
    (async function* () {
      for await (const chunk of response.body) {
        receivedBytes += chunk.length;
        if (receivedBytes > maxBytes()) {
          throw new Error(`Gateway TXT file exceeds the configured size limit (${maxBytes()} bytes).`);
        }
        yield chunk;
      }
    })()
  );
  return { stream: limitedStream, sourceFile: `gateway-export-${machineId}.txt` };
}
