import 'dotenv/config';
import pino from 'pino';
import { connectMongo, disconnectMongo } from './src/db.js';
import { receiveBatch, deleteBatch } from './src/sqs.js';
import { storeMessageRows } from './src/store.js';

const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  transport: process.env.NODE_ENV === 'development' ? { target: 'pino-pretty' } : undefined
});

const QUEUE_URL = process.env.SQS_QUEUE_URL;
if (!QUEUE_URL) {
  logger.error('SQS_QUEUE_URL not set');
  process.exit(1);
}

let running = true;

async function loop() {
  logger.info('SQS worker started');
  while (running) {
    try {
      const batch = await receiveBatch();
      if (!batch.length) continue;

      // Process each message; isolate failures
      const results = await Promise.allSettled(
        batch.map(async (msg) => {
          const body = msg.Body || '';
          const { inserted, duplicates } = await storeMessageRows({
            messageId: msg.MessageId,
            body
          });
          logger.info({ messageId: msg.MessageId, inserted, duplicates }, 'Processed SQS message');
        })
      );

      // Delete only successfully processed messages
      const okMsgs = batch.filter((_, i) => results[i].status === 'fulfilled');
      if (okMsgs.length) {
        await deleteBatch(okMsgs);
      }

      // Log failures (let DLQ/redrive handle retries)
      results.forEach((r, i) => {
        if (r.status === 'rejected') {
          logger.error({ messageId: batch[i].MessageId, err: r.reason?.message }, 'Processing failed (message not deleted)');
        }
      });
    } catch (err) {
      logger.error({ err }, 'Top-level poll error');
      // brief backoff
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
  logger.info('SQS worker stopped');
}

async function main() {
  await connectMongo();
  await loop();
}

// Graceful shutdown
function shutdown() {
  if (!running) return;
  running = false;
  logger.info('Shutting down...');
  setTimeout(async () => {
    try {
      await disconnectMongo();
    } finally {
      process.exit(0);
    }
  }, 800);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

main().catch((err) => {
  logger.error({ err }, 'Fatal start error');
  process.exit(1);
});
