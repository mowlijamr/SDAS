import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';

import Firmware from '../models/firmware.model.js';
import FotaJob from '../models/fotajob.model.js';
import Devices from '../models/devices.model.js';
import DevicesMap from '../models/deviceMap.model.js';
import CotaJob from '../models/cotajob.model.js';

const region = process.env.AWS_REGION || 'ap-south-1';
const FIRMWARE_BUCKET = process.env.FIRMWARE_BUCKET;
const s3 = new S3Client({ region });

const UPLOAD_DIR = path.join(process.cwd(), 'uploads', 'firmware');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    cb(null, file.originalname);
  }
});

const uploadFirmwareMw = multer({
  storage,
  limits: { fileSize: 100 * 1024 * 1024 }, // 100MB
  fileFilter: (_req, file, cb) => {
    const ok = ['.bin', '.img', '.zip', '.tar', '.gz', '.tgz'];
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ok.includes(ext)) return cb(new Error('Unsupported file type'));
    cb(null, true);
  }
}).single('file');

function buildFirmwareS3Key(modelNumber, version, fileName) {
  const ts = new Date()
    .toISOString()
    .replace(/[-:.TZ]/g, '')
    .slice(0, 14); // YYYYMMDDHHMMSS
  const safeModel = modelNumber.replace(/[^\w.-]+/g, '_');
  const safeVer = version.replace(/[^\w.-]+/g, '_');
  return `firmware/${safeModel}/${safeVer}/${ts}__${fileName}`;
}

function publicUrlFromKey(bucket, key) {
  // Use virtual-hosted–style URL
  return `https://${bucket}.s3.${region}.amazonaws.com/${encodeURIComponent(key).replace(/%2F/g, '/')}`;
}

async function putLocalFileToS3(localPath, key, contentType) {
  const body = fs.createReadStream(localPath);
  await s3.send(
    new PutObjectCommand({
      Bucket: FIRMWARE_BUCKET,
      Key: key,
      Body: body,
      ContentType: contentType || 'application/octet-stream'
    })
  );
}

// ----- 2.1 Upload firmware (multipart → S3 → DB) -----
const uploadFirmware = async (req, res, next) => {
  let localFilePath = null;
  try {
    const modelNumber = String(req.body?.modelNumber || '').trim();
    const version = String(req.body?.version || '').trim();
    const notes = String(req.body?.notes || '').trim();
    const file = req.file;

    if (!modelNumber) return res.status(400).json({ status: false, message: 'modelNumber is required' });
    if (!version || !/^v?\d+(\.\d+){0,2}$/i.test(version)) {
      return res.status(400).json({ status: false, message: 'version must look like v1 or v1.2.3' });
    }
    if (!file) return res.status(400).json({ status: false, message: 'file is required' });

    localFilePath = file.path;
    const key = buildFirmwareS3Key(modelNumber, version, file.originalname);
    const contentType = file.mimetype || 'application/octet-stream';
    const dup = await Firmware.findOne({ modelNumber, version, isdeleted: false }).lean();
    if (dup) {
      return res.status(409).json({ status: false, message: 'This model+version already exists' });
    }
    await putLocalFileToS3(localFilePath, key, contentType);
    const fileUrl = publicUrlFromKey(FIRMWARE_BUCKET, key);
    const doc = await Firmware.create({
      modelNumber,
      version,
      s3Key: key,
      fileUrl,
      contentType,
      notes,
      createdBy: req?.user?._id || null
    });
    return res.status(201).json({
      status: true,
      message: 'Firmware uploaded',
      data: { _id: doc._id, modelNumber, version, fileUrl, s3Key: key }
    });
  } catch (err) {
    console.log('err ', err);
    if (err?.code === 11000) {
      return res.status(409).json({ status: false, message: 'Duplicate firmware version for this model' });
    }
    return next(err);
  } finally {
    if (localFilePath) {
      fs.promises.unlink(localFilePath).catch(() => {});
    }
  }
};

const listFirmware = async (_req, res, next) => {
  try {
    const rows = await Firmware.find({ isdeleted: false }).sort({ createdAt: -1 }).lean();
    return res.json({ status: true, message: 'OK', data: rows });
  } catch (err) {
    return next(err);
  }
};

async function nextFotaJobId() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const prefix = `FJ${y}${m}${day}-`;
  const start = new Date(y, d.getMonth(), d.getDate(), 0, 0, 0, 0);
  const end = new Date(y, d.getMonth(), d.getDate(), 23, 59, 59, 999);
  const cnt = await FotaJob.countDocuments({ queuedAt: { $gte: start, $lte: end } });
  return `${prefix}${String(cnt + 1).padStart(5, '0')}`;
}

const pushFota = async (req, res, next) => {
  try {
    const customerId = String(req.body?.customerId || '').trim();
    const version = String(req.body?.version || '').trim();
    const deviceIdOpt = req.body?.deviceId ? String(req.body.deviceId).trim() : '';
    if (!customerId) return res.status(400).json({ status: false, message: 'customerId is required' });
    if (!version) return res.status(400).json({ status: false, message: 'version is required' });
    const fw = await Firmware.findOne({ version, isdeleted: false }).lean();
    if (!fw) return res.status(404).json({ status: false, message: 'Firmware not found for model+version' });
    let deviceIds = [];
    if (deviceIdOpt) {
      const link = await DevicesMap.findOne({ customerId, deviceId: deviceIdOpt, isdeleted: false }).lean();
      if (!link) {
        return res.status(403).json({ status: false, message: 'Device does not belong to this customer' });
      }
      const d = await Devices.findOne({ deviceId: deviceIdOpt, isdeleted: false }).lean();
      deviceIds = [deviceIdOpt];
    } else {
      const links = await DevicesMap.find({ customerId, isdeleted: false }).select({ deviceId: 1 }).lean();
      const ids = links.map((r) => r.deviceId);
      if (!ids.length) {
        return res.status(404).json({ status: false, message: 'No devices found for customer' });
      }
      const owningDevices = await Devices.find({ deviceId: { $in: ids }, isdeleted: false })
        .select({ deviceId: 1 })
        .lean();
      deviceIds = owningDevices.map((d) => d.deviceId);
      if (!deviceIds.length) {
        return res.status(404).json({ status: false, message: 'No matching devices (modelNumber mismatch)' });
      }
    }
    let created = 0,
      skipped = 0;
    for (const dev of deviceIds) {
      try {
        const jobId = await nextFotaJobId();
        await FotaJob.create({
          jobId,
          customerId,
          deviceId: dev,
          version,
          modelNumber: req.body.modelNumber,
          firmwareKey: fw.s3Key,
          firmwareUrl: fw.fileUrl,
          status: 'queued',
          triggeredBy: req?.user?._id || null
        });
        created++;
      } catch (e) {
        if (e?.code === 11000) skipped++;
        else throw e;
      }
    }
    return res.json({
      status: true,
      message: `FOTA queued. created=${created}, skipped=${skipped}`,
      data: { created, skipped }
    });
  } catch (err) {
    return next(err);
  }
};

const updateFotaStatus = async (req, res, next) => {
  try {
    const { deviceId, status, message } = req.body || {};
    const fotaID = req.body.fotaID || req.body.jobId || req.body.id;
    if (!fotaID || !deviceId) {
      return res.status(400).json({ status: false, message: 'fotaID and deviceId are required.' });
    }
    const s = String(status || '')
      .toLowerCase()
      .trim();
    const allowed = ['downloaded', 'installed', 'passed', 'failed'];
    if (!allowed.includes(s)) {
      return res.status(400).json({ status: false, message: 'Status must be one of "downloaded", "installed", "passed", or "failed".' });
    }
    const job = await FotaJob.findOne({
      jobId: fotaID,
      deviceId,
      isdeleted: { $ne: true }
    }).lean();
    if (!job) {
      return res.status(404).json({ status: false, message: 'Job not found.' });
    }
    const now = new Date();
    const set = {};
    if (s === 'downloaded') {
      set['result.downloadedAt'] = now;
      if (job.status === 'queued') {
        set.status = 'running';
        set.startedAt = now;
      }
    } else if (s === 'installed') {
      set['result.installedAt'] = now;
      if (job.status === 'queued') {
        set.status = 'running';
        set.startedAt = now;
      }
    } else if (s === 'passed') {
      set.status = 'passed';
      set.finishedAt = now;
      set['result.ok'] = true;
      if (message) set['result.message'] = String(message);
      if (!job.startedAt) set.startedAt = now;
    } else if (s === 'failed') {
      set.status = 'failed';
      set.finishedAt = now;
      set['result.ok'] = false;
      if (message) set['result.message'] = String(message);
      if (!job.startedAt) set.startedAt = now;
    }
    const updated = await FotaJob.findOneAndUpdate({ _id: job._id }, { $set: set }, { new: true }).lean();
    if (!updated) {
      return res.status(500).json({ status: false, message: 'Failed to update job.' });
    }
    let devicePatched = 0;
    if (updated.status === 'passed') {
      const upd = await Devices.updateOne(
        { deviceId: updated.deviceId, isdeleted: false },
        {
          $set: {
            softwareVersion: updated.version,
            updatedBy: req.user?._id || null,
            updatedAt: new Date()
          }
        }
      );
      devicePatched = upd?.modifiedCount ?? 0;
    }
    return res.status(200).json({
      status: true,
      message: 'FOTA job updated.',
      jobId: updated.jobId,
      finalStatus: updated.status,
      milestones: {
        downloadedAt: updated?.result?.downloadedAt || null,
        installedAt: updated?.result?.installedAt || null
      },
      devicePatched
    });
  } catch (err) {
    return next(err);
  }
};

export default {
  uploadFirmwareMw: uploadFirmwareMw,
  uploadFirmware: uploadFirmware,
  listFirmware: listFirmware,
  pushFota: pushFota,
  updateFotaStatus: updateFotaStatus
};
