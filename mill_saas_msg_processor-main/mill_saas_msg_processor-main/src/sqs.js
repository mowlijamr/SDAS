import { SQSClient, ReceiveMessageCommand, DeleteMessageBatchCommand } from '@aws-sdk/client-sqs';
import pino from 'pino';

const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  transport: process.env.NODE_ENV === 'development' ? { target: 'pino-pretty' } : undefined
});

const REGION = process.env.AWS_REGION || 'ap-south-1';
const QUEUE_URL = process.env.SQS_QUEUE_URL;
const WAIT_TIME = Number(process.env.POLL_WAIT_SECONDS || 20);
const BATCH_SIZE = Math.min(Number(process.env.BATCH_SIZE || 10), 10);

export const sqs = new SQSClient({ region: REGION });

export async function receiveBatch() {
  const cmd = new ReceiveMessageCommand({
    QueueUrl: QUEUE_URL,
    MaxNumberOfMessages: BATCH_SIZE,
    WaitTimeSeconds: WAIT_TIME
  });
  const res = await sqs.send(cmd);
  return res.Messages ?? [];
}

export async function deleteBatch(messages) {
  if (!messages.length) return;
  const entries = messages.map((m) => ({
    Id: m.MessageId,
    ReceiptHandle: m.ReceiptHandle
  }));
  const cmd = new DeleteMessageBatchCommand({
    QueueUrl: QUEUE_URL,
    Entries: entries
  });
  const res = await sqs.send(cmd);

  const failed = res.Failed ?? [];
  if (failed.length) {
    failed.forEach((f) => logger.error({ failed: f }, 'SQS delete failed'));
  }
  return { failed };
}
