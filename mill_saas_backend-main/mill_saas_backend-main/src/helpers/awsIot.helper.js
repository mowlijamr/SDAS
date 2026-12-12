import {
  IoTClient,
  CreateThingCommand,
  CreateKeysAndCertificateCommand,
  DescribeEndpointCommand,
  AttachPolicyCommand,
  CreatePolicyCommand,
  AttachThingPrincipalCommand,
  DetachThingPrincipalCommand,
  DeleteThingCommand,
  DetachPolicyCommand,
  DeletePolicyCommand,
  UpdateCertificateCommand,
  DeleteCertificateCommand
} from '@aws-sdk/client-iot';
import { S3Client, PutObjectCommand, DeleteObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
dotenv.config();

const iot = new IoTClient({ region: process.env.AWS_REGION });
const s3 = new S3Client({ region: process.env.AWS_REGION });
const ARTIFACTS_BUCKET = process.env.DEVICE_ARTIFACTS_BUCKET;
const FIRMWARE_BUCKET = process.env.FIRMWARE_BUCKET;
const S3_PUBLIC_BASE = `https://${FIRMWARE_BUCKET}.s3.${process.env.AWS_REGION}.amazonaws.com/`;
const FIRMWARE_PREFIX = 'firmware';
const BUCKET = process.env.DEVICE_ARTIFACTS_BUCKET;
const ROOT_CA = fs.readFileSync('src/helpers/root-CA.crt', 'utf8');
const POLICY_TEMPLATE = (thing) => ({
  Version: '2012-10-17',
  Statement: [
    {
      Effect: 'Allow',
      Action: ['iot:Connect'],
      Resource: [`arn:aws:iot:${process.env.AWS_REGION}:${process.env.AWS_ACCOUNT_ID}:client/${thing}`]
    },
    {
      Effect: 'Allow',
      Action: ['iot:Publish'],
      Resource: [`arn:aws:iot:${process.env.AWS_REGION}:${process.env.AWS_ACCOUNT_ID}:topic/devices/*/telemetry`]
    },
    {
      Effect: 'Allow',
      Action: ['iot:Subscribe', 'iot:Receive'],
      Resource: [`arn:aws:iot:${process.env.AWS_REGION}:${process.env.AWS_ACCOUNT_ID}:topicfilter/devices/*/cmd`, `arn:aws:iot:${process.env.AWS_REGION}:${process.env.AWS_ACCOUNT_ID}:topic/devices/*/cmd`]
    },
    {
      Effect: 'Allow',
      Action: ['iot:Publish'],
      Resource: [`arn:aws:iot:${process.env.AWS_REGION}:${process.env.AWS_ACCOUNT_ID}:topic/$aws/things/\${iot:Connection.Thing.ThingName}/shadow/*`]
    },
    {
      Effect: 'Allow',
      Action: ['iot:Subscribe'],
      Resource: [`arn:aws:iot:${process.env.AWS_REGION}:${process.env.AWS_ACCOUNT_ID}:topicfilter/$aws/things/\${iot:Connection.Thing.ThingName}/shadow/*`]
    },
    {
      Effect: 'Allow',
      Action: ['iot:Receive'],
      Resource: [`arn:aws:iot:${process.env.AWS_REGION}:${process.env.AWS_ACCOUNT_ID}:topic/$aws/things/\${iot:Connection.Thing.ThingName}/shadow/*`]
    }
  ]
});

export async function createThingWithKeysAndCert(thingName) {
  await iot.send(new CreateThingCommand({ thingName }));
  const ep = await iot.send(new DescribeEndpointCommand({ endpointType: 'iot:Data-ATS' }));
  const kc = await iot.send(new CreateKeysAndCertificateCommand({ setAsActive: true }));
  if (!kc?.certificateArn || !kc?.certificateId || !kc?.certificatePem || !kc?.keyPair?.PrivateKey) {
    throw new Error('Failed to create IoT certificate');
  }
  return {
    endpoint: ep.endpointAddress,
    thingName,
    policyName: `pol-${thingName}`,
    certificateId: kc.certificateId,
    certificateArn: kc.certificateArn,
    certPem: kc.certificatePem,
    privateKey: kc.keyPair.PrivateKey,
    rootCa: ROOT_CA
  };
}

export async function ensureAndAttachPolicy(thingName, certificateArn) {
  const policyName = `pol-${thingName}`;
  const policyDoc = JSON.stringify(POLICY_TEMPLATE(thingName));

  try {
    await iot.send(new CreatePolicyCommand({ policyName, policyDocument: policyDoc }));
  } catch (e) {
    if (!e || e.name !== 'ResourceAlreadyExistsException') throw e;
  }

  await iot.send(new AttachPolicyCommand({ policyName, target: certificateArn }));
}

export async function attachCertToThing(thingName, certificateArn) {
  await iot.send(new AttachThingPrincipalCommand({ thingName, principal: certificateArn }));
}

export async function uploadArtifactsToS3({ thingName, certPem, privateKey, rootCa }) {
  console.log('bucket method called ');
  const certPemKey = `certs/${thingName}.pem`;
  const privateKeyKey = `keys/${thingName}.key`;
  const rootCaKey = `ca/${thingName}-AmazonRootCA1.pem`;
  console.log('BUCKET', BUCKET);
  await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: certPemKey, Body: certPem }));
  await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: privateKeyKey, Body: privateKey }));
  await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: rootCaKey, Body: rootCa }));
  return {
    certPemPath: `s3://${BUCKET}/${certPemKey}`,
    privateKeyPath: `s3://${BUCKET}/${privateKeyKey}`,
    rootCaPath: `s3://${BUCKET}/${rootCaKey}`,
    s3Keys: { certPemKey, privateKeyKey, rootCaKey }
  };
}

export async function cleanupIotArtifactsOnError(art) {
  try {
    await iot.send(new DetachPolicyCommand({ policyName: art.policyName, target: art.certificateArn })).catch(() => {});
    await iot.send(new DetachThingPrincipalCommand({ thingName: art.thingName, principal: art.certificateArn })).catch(() => {});
    await iot.send(new UpdateCertificateCommand({ certificateId: art.certificateId, newStatus: 'INACTIVE' })).catch(() => {});
    await iot.send(new DeleteCertificateCommand({ certificateId: art.certificateId, forceDelete: true })).catch(() => {});
    await iot.send(new DeletePolicyCommand({ policyName: art.policyName })).catch(() => {});
    await iot.send(new DeleteThingCommand({ thingName: art.thingName })).catch(() => {});
  } catch (_) {}
  if (art.s3Keys) {
    const { certPemKey, privateKeyKey, rootCaKey } = art.s3Keys;
    await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: certPemKey })).catch(() => {});
    await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: privateKeyKey })).catch(() => {});
    await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: rootCaKey })).catch(() => {});
  }
}

export async function downloadFileFrmS3(url) {
  const cmd = new GetObjectCommand({ Bucket: url.bucket, Key: url.key });
  const data = await s3.send(cmd);
  return data;
}

export async function parseS3Url(input) {
  if (!input || typeof input !== 'string') return null;
  if (input.startsWith('s3://')) {
    const without = input.slice('s3://'.length);
    const slash = without.indexOf('/');
    if (slash === -1) return null;
    const bucket = without.slice(0, slash);
    const key = without.slice(slash + 1);
    return { bucket, key };
  }
  try {
    const u = new URL(input);
    const host = u.hostname;
    const vh = host.match(/^(.+)\.s3[.-](?:accelerate\.)?(?:dualstack\.)?([a-z0-9-]+)?\.amazonaws\.com$/i) || host.match(/^(.+)\.s3\.amazonaws\.com$/i);
    if (vh) {
      const bucket = vh[1];
      const key = decodeURIComponent(u.pathname.replace(/^\/+/, ''));
      return { bucket, key };
    }
    if (/^s3[.-](?:accelerate\.)?(?:dualstack\.)?[a-z0-9-]*\.amazonaws\.com$/i.test(host) || /^s3\.amazonaws\.com$/i.test(host)) {
      const parts = u.pathname.split('/').filter(Boolean);
      if (parts.length >= 2) {
        const bucket = parts.shift();
        const key = decodeURIComponent(parts.join('/'));
        return { bucket, key };
      }
    }
  } catch {}
  return null;
}

function makeFirmwareKey(modelNumber, version, fileName) {
  const safeModel = String(modelNumber)
    .trim()
    .replace(/[^a-z0-9._-]/gi, '_');
  const safeVer = String(version)
    .trim()
    .replace(/[^a-z0-9._-]/gi, '_');
  const ts = Date.now();
  const base = path.basename(fileName);
  return `${FIRMWARE_PREFIX}/${safeModel}/${safeVer}/${ts}-${base}`;
}

// Public URL (works with or without S3_PUBLIC_BASE)
function publicUrlFromKey(key) {
  if (S3_PUBLIC_BASE) return `${S3_PUBLIC_BASE}/${key}`;
  return `https://${FIRMWARE_BUCKET}.s3.${REGION}.amazonaws.com/${encodeURI(key)}`;
}

/**
 * Create a presigned POST for browser upload
 * returns: { url, fields, s3Key, fileUrl }
 */
export async function presignFirmwareUpload(opts) {
  const { modelNumber, version, fileName, contentType, maxSizeMB = 200 } = opts;
  if (!modelNumber || !version || !fileName || !contentType) {
    throw new Error('modelNumber, version, fileName, contentType are required');
  }

  const Key = makeFirmwareKey(modelNumber, version, fileName);
  const maxBytes = Math.max(1, Math.floor(maxSizeMB * 1024 * 1024));

  const { url, fields } = await createPresignedPost(s3, {
    Bucket: FIRMWARE_BUCKET,
    Key,
    Conditions: [
      ['starts-with', '$Content-Type', ''],
      ['content-length-range', 1, maxBytes]
    ],
    Expires: 60 * 5 // 5 min
  });

  const fileUrl = publicUrlFromKey(Key);
  // Add recommended field explicitly for browsers
  const mergedFields = { ...fields, 'Content-Type': contentType };

  return { url, fields: mergedFields, s3Key: Key, fileUrl };
}

/**
 * Optional server-side upload (when you upload from server instead of browser)
 */
export async function uploadFirmwareBuffer(opts) {
  const { modelNumber, version, fileName, buffer, contentType = 'application/octet-stream', cacheControl = 'public, max-age=31536000, immutable' } = opts;
  const Key = makeFirmwareKey(modelNumber, version, fileName);

  await s3.send(
    new PutObjectCommand({
      Bucket: FIRMWARE_BUCKET,
      Key,
      Body: buffer,
      ContentType: contentType,
      CacheControl: cacheControl
    })
  );

  return { s3Key: Key, fileUrl: publicUrlFromKey(Key) };
}

export { iot, s3, ARTIFACTS_BUCKET, FIRMWARE_BUCKET, FIRMWARE_PREFIX, publicUrlFromKey };
