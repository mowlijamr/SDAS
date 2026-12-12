import constants from '../helpers/constants.js';
import { findByApiKey } from './deviceAuth.store.js';

const safeTrim = (v) => (v === null || v === undefined ? '' : String(v)).trim();

function extractApiKey(req) {
  const x = safeTrim(req.headers['x-api-key']);
  if (x) return x;
  const auth = safeTrim(req.headers['authorization']);
  if (auth && /^bearer\s+/i.test(auth)) return safeTrim(auth.replace(/^bearer\s+/i, ''));
  return '';
}

export const requireDeviceApiKey = (req, res, next) => {
  const apiKey = extractApiKey(req);
  if (!apiKey) {
    return res.status(constants.HTTPS_UNAUTHORIZED || 401).json({
      status: false,
      message: 'API key is required'
    });
  }
  const device = findByApiKey(apiKey);
  if (!device) {
    return res.status(constants.HTTPS_UNAUTHORIZED || 401).json({
      status: false,
      message: 'Invalid API key'
    });
  }
  req.deviceAuth = { serial: device.serial, apiKey: device.apiKey };
  return next();
};
