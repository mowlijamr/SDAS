import crypto from 'crypto';
const deviceKeyStore = new Map();
export function createOrRotateApiKey(serial) {
  const apiKey = crypto.randomBytes(32).toString('hex');
  const doc = {
    serial,
    apiKey,
    createdAt: Date.now(),
    expiresAt: null
  };
  deviceKeyStore.set(serial, doc);
  return doc;
}

export function findByApiKey(apiKey) {
  for (const doc of deviceKeyStore.values()) {
    if (doc.apiKey === apiKey) return doc;
  }
  return null;
}
