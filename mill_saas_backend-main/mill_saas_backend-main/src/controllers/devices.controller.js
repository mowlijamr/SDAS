import constants from '../helpers/constants.js';
import logger from '../helpers/logger.js';
import mongoose from 'mongoose';
import Devices from '../models/devices.model.js';
import DevicesMap from '../models/deviceMap.model.js';
import Machines from '../models/machine.model.js';
import Counter from '../models/counter.model.js';
import { createThingWithKeysAndCert, ensureAndAttachPolicy, attachCertToThing, uploadArtifactsToS3, cleanupIotArtifactsOnError, downloadFileFrmS3, parseS3Url } from '../helpers/awsIot.helper.js';
import { createOrRotateApiKey } from '../midlewares/deviceAuth.store.js';

const safeTrim = (v) => (v === null || v === undefined ? '' : String(v)).trim();

export const getNextDeviceId = async () => {
  const counter = await Counter.findOneAndUpdate({ name: 'device' }, { $inc: { seq: 1 } }, { new: true, upsert: true });
  const padded = String(counter.seq).padStart(5, '0');
  return `RTMAT${padded}`;
};

function buildTopics(thingName, deviceId) {
  return {
    telemetryPub: `devices/${deviceId}/telemetry`,
    cmdSub: `devices/${thingName}/cmd`,
    shadow: `$aws/things/${thingName}/shadow`
  };
}

const deviceLogin = async (req, res) => {
  const username = safeTrim(req.body?.username);
  const password = safeTrim(req.body?.password);
  if (!username || !password || username !== password) {
    return res.status(constants.HTTPS_UNAUTHORIZED || 401).json({
      status: false,
      message: 'Invalid device credentials'
    });
  }
  const serial = username;
  const { apiKey } = createOrRotateApiKey(serial);
  return res.status(constants.HTTPS_SUCCESS).json({
    status: true,
    message: 'Device authenticated',
    data: {
      serial,
      apiKey,
      expiresAt: null
    }
  });
};

const adDevice = async (req, res, next) => {
  let created = null;
  try {
    const body = req.body;
    const existing = await Devices.findOne({ serialNumber: body.serialNumber, isdeleted: false }).lean();
    if (existing) {
      return res.status(409).json({ status: false, message: 'Duplicate serialNumber.' });
    }
    const deviceId = await getNextDeviceId();
    const thingName = `dev-${deviceId}`;
    created = await createThingWithKeysAndCert(thingName);
    await ensureAndAttachPolicy(thingName, created.certificateArn);
    await attachCertToThing(thingName, created.certificateArn);
    const keyStore = await uploadArtifactsToS3({
      thingName,
      certPem: created.certPem,
      privateKey: created.privateKey,
      rootCa: created.rootCa
    });
    const topics = buildTopics(thingName, deviceId);
    const doc = await Devices.create({
      deviceId,
      serialNumber: body.serialNumber,
      modelNumber: body.modelNumber,
      softwareVersion: body.softwareVersion,
      hardwareVersion: body.hardwareVersion ?? null,
      eolDate: body.eolDate ? new Date(body.eolDate) : null,
      description: body.description ?? '',
      bulkUpdate: body.bulkUpdate ?? false,
      status: 'Created',
      iotdata: {
        thingName,
        endpoint: created.endpoint,
        policyName: created.policyName,
        certificateId: created.certificateId,
        certificateArn: created.certificateArn,
        keyStore: {
          certPemPath: keyStore.certPemPath,
          privateKeyPath: keyStore.privateKeyPath,
          rootCaPath: keyStore.rootCaPath
        },
        topics
      },
      isdeleted: false,
      createdBy: req.body.userId || null,
      updatedBy: req.body.userId || null
    });
    console.log('doc ', doc);
    return res.status(201).json({
      status: true,
      message: 'Device created.',
      data: {
        _id: doc._id,
        deviceId: doc.deviceId,
        iot: {
          thingName,
          endpoint: created.endpoint,
          policyName: created.policyName,
          certificateId: created.certificateId,
          topics
        }
      }
    });
  } catch (err) {
    if (created) {
      try {
        await cleanupIotArtifactsOnError(created);
      } catch (_) {}
    }
    if (err && err.code === 11000) {
      return res.status(409).json({ status: false, message: 'Duplicate key.' });
    }
    console.log('err ', err);
    return next(err);
  }
};

const listDevices = async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const skip = (page - 1) * limit;

    const q = (req.query.q || '').trim();
    const status = (req.query.status || '').trim();

    const filter = {
      ...{ isdeleted: false },
      ...(status ? { status } : {}),
      ...(q
        ? {
            $or: [{ deviceId: new RegExp(q, 'i') }, { serialNumber: new RegExp(q, 'i') }, { modelNumber: new RegExp(q, 'i') }]
          }
        : {})
    };

    const [rows, total] = await Promise.all([Devices.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), Devices.countDocuments(filter)]);

    return res.json({
      status: true,
      message: 'OK',
      data: rows,
      meta: { page, limit, total, pages: Math.ceil(total / limit) }
    });
  } catch (err) {
    next(err);
  }
};

const listunprovisionedDevices = async (req, res, next) => {
  try {
    const filter = {
      isdeleted: false,
      status: 'Created'
    };
    const rows = await Devices.find(filter).sort({ createdAt: -1 });
    return res.json({
      status: true,
      message: 'OK',
      data: rows
    });
  } catch (err) {
    next(err);
  }
};

const editDevice = async (req, res, next) => {
  try {
    const tenantId = req.body.entiId;
    if (!tenantId) {
      return res.status(400).json({ status: false, message: 'Missing tenant (entiId).' });
    }
    const id = req.params.id;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ status: false, message: 'Invalid device id.' });
    }
    const existing = await Devices.findOne({ _id: id, tenantId, isdeleted: false }).lean();
    if (!existing) {
      return res.status(404).json({ status: false, message: 'Device not found.' });
    }
    if (existing.status === 'Provisioned') {
      return res.status(400).json({ status: false, message: 'Cannot edit after Provisioned status.' });
    }
    const { serialNumber, modelNumber, softwareVersion, hardwareVersion, eolfDate, description, bulkUpdate } = req.body;
    const update = {
      ...(serialNumber !== undefined ? { serialNumber } : {}),
      ...(modelNumber !== undefined ? { modelNumber } : {}),
      ...(softwareVersion !== undefined ? { softwareVersion } : {}),
      ...(hardwareVersion !== undefined ? { hardwareVersion } : {}),
      ...(eolfDate !== undefined ? { eolfDate } : {}),
      ...(description !== undefined ? { description } : {}),
      ...(bulkUpdate !== undefined ? { bulkUpdate } : {}),
      updatedBy: req.body.userId || null
    };
    await Devices.updateOne({ _id: id, tenantId }, { $set: update });
    return res.json({ status: true, message: 'Device updated.' });
  } catch (err) {
    if (err?.code === 11000) {
      const field = Object.keys(err.keyValue || {})[0] || 'field';
      return res.status(409).json({ status: false, message: `Duplicate ${field}.` });
    }
    next(err);
  }
};

const deleteDevice = async (req, res, next) => {
  try {
    const tenantId = req.body.entiId;
    if (!tenantId) {
      return res.status(400).json({ status: false, message: 'Missing tenant (entiId).' });
    }

    const id = req.params.id;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ status: false, message: 'Invalid device id.' });
    }

    const existing = await Devices.findOne({ _id: id, tenantId, isdeleted: false }).lean();
    if (!existing) {
      return res.status(404).json({ status: false, message: 'Device not found.' });
    }
    await Devices.updateOne({ _id: id, tenantId }, { $set: { isdeleted: true, updatedBy: req.body.userId || null } });

    return res.json({ status: true, message: 'Device deleted.' });
  } catch (err) {
    next(err);
  }
};

const mapDevice = async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    const { deviceId, deviceRef, customerId, numMachines, frequency, location, notes = null } = req.body;

    if ((!deviceId && !deviceRef) || !customerId || !numMachines || !frequency || !location) {
      return res.status(400).json({
        status: false,
        message: 'deviceId or deviceRef, customerId, numMachines, frequencyHz, and location are required.'
      });
    }
    let device;
    if (deviceId) {
      device = await Devices.findOne({ deviceId, isdeleted: false }).lean();
    } else {
      if (!mongoose.Types.ObjectId.isValid(String(deviceRef))) {
        return res.status(400).json({ status: false, message: 'Invalid deviceRef.' });
      }
      device = await Devices.findOne({ _id: deviceRef, isdeleted: false }).lean();
    }
    if (!device) {
      return res.status(404).json({ status: false, message: 'Device not found or deleted.' });
    }

    const existingActive = await DevicesMap.findOne({
      deviceRef: device._id,
      isdeleted: false,
      status: { $in: ['linked', 'active', 'suspended'] }
    }).lean();
    if (existingActive) {
      return res.status(400).json({
        status: false,
        message: 'Device already has an active mapping. Unlink it before creating a new one.'
      });
    }
    await session.withTransaction(async () => {
      await DevicesMap.create(
        [
          {
            deviceRef: device._id,
            deviceId: device.deviceId,
            ethIp: req.body.ethIp ?? null,
            ethGw: req.body.ethGw ?? null,
            ethMask: req.body.ethMask ?? null,
            customerId,
            numMachines,
            frequency,
            location,
            status: 'linked',
            linkedAt: Date.now(),
            unlinkedAt: null,
            notes,
            isdeleted: false,
            createdBy: req.body.userId || null,
            updatedBy: req.body.userId || null
          }
        ],
        { session }
      );
      if (device.status !== 'Provisioned') {
        await Devices.updateOne({ _id: device._id, isdeleted: false }, { $set: { status: 'Provisioned', updatedBy: req.body.userId || null } }, { session });
      }
    });
    return res.status(201).json({
      status: true,
      message: 'Device mapped to customer and marked as Provisioned.'
    });
  } catch (err) {
    next(err);
  } finally {
    session.endSession();
  }
};

const listDevicesByCustomer = async (req, res, next) => {
  try {
    const customerId = req.body.customerId;
    if (!mongoose.Types.ObjectId.isValid(customerId)) {
      return res.status(400).json({ status: false, message: 'Invalid customerId.' });
    }

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const skip = (page - 1) * limit;

    const q = (req.query.q || '').trim();
    const status = (req.query.status || '').trim();
    const includeUnlinked = String(req.query.includeUnlinked || 'false').toLowerCase() === 'true';

    const filter = {
      isdeleted: false,
      customerId: new mongoose.Types.ObjectId(customerId),
      ...(status ? { status } : {}),
      ...(!includeUnlinked && !status ? { status: { $in: ['linked', 'active', 'suspended'] } } : {}),
      ...(q
        ? {
            $or: [{ deviceId: new RegExp(q, 'i') }, { location: new RegExp(q, 'i') }, { notes: new RegExp(q, 'i') }]
          }
        : {})
    };

    const [rows, total] = await Promise.all([
      DevicesMap.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate({
          path: 'deviceRef',
          select: '_id deviceId serialNumber modelNumber softwareVersion hardwareVersion status isdeleted'
        })
        .populate({ path: 'customerId', select: '_id companyName' })
        .lean(),
      DevicesMap.countDocuments(filter)
    ]);

    return res.json({
      status: true,
      message: 'OK',
      data: rows,
      meta: { page, limit, total, pages: Math.ceil(total / limit) }
    });
  } catch (err) {
    next(err);
  }
};

const handshakeDevice = async (req, res, next) => {
  try {
    const { serialNumber } = req.body || {};
    if (!serialNumber || typeof serialNumber !== 'string') {
      return res.status(400).json({ status: false, message: 'serialNumber is required' });
    }
    const doc = await Devices.findOne({ serialNumber, isdeleted: false }).lean();
    if (!doc) {
      return res.status(404).json({ status: false, message: 'Device not registered' });
    }
    const iot = doc.iotdata || {};
    if (!iot.thingName || !iot.endpoint || !iot.keyStore) {
      return res.status(409).json({ status: false, message: 'Device exists but not provisioned yet' });
    }
    const response = {
      device_id: doc.deviceId,
      clientId: iot.thingName,
      cota: false,
      fota: false,
      fota_url: '',
      mqttDetails: {
        url: iot.endpoint,
        port: 8883,
        ca: iot.keyStore.rootCaPath,
        client: iot.keyStore.certPemPath,
        key: iot.keyStore.privateKeyPath,
        cota_topic: iot.topics.cmdSub,
        payload_topic: iot.topics.telemetryPub
      }
    };
    return res.status(200).json({
      status: true,
      data: response
    });
  } catch (err) {
    return next(err);
  }
};

const downloadFile = async (req, res, next) => {
  try {
    const url = req.body.url;
    const parsed = await parseS3Url(url);
    if (!parsed) {
      return res.status(constants.HTTPS_BAD_REQUEST).json({ status: false, message: 'Invalid S3 URL. Pass full bucket URL.' });
    }
    const data = await downloadFileFrmS3(parsed);
    res.setHeader('Content-Type', data.ContentType || 'application/octet-stream');
    data.Body.on('error', next);
    data.Body.pipe(res);
  } catch (err) {
    if (err?.$metadata?.httpStatusCode === 404) {
      return res.status(constants.HTTPS_NOT_FOUND).json({ status: false, message: 'File not found in S3' });
    }
    return next(err);
  }
};

const deviceView = async (req, res, next) => {
  try {
    const { recId } = req.body || {};
    if (!recId || !mongoose.Types.ObjectId.isValid(recId)) {
      return res.status(400).json({ status: false, message: 'Valid device recId (_id) is required.' });
    }
    const device = await Devices.findOne({ _id: recId, isdeleted: { $ne: true } })
      .select({
        _id: 1,
        deviceId: 1,
        serialNumber: 1,
        modelNumber: 1,
        softwareVersion: 1,
        hardwareVersion: 1,
        status: 1,
        description: 1,
        iotdata: 1,
        createdAt: 1,
        updatedAt: 1
      })
      .lean();
    if (!device) {
      return res.status(404).json({ status: false, message: 'Device not found.' });
    }
    const link = await DevicesMap.findOne({
      isdeleted: { $ne: true },
      $or: [{ deviceRef: device._id }, { deviceId: device.deviceId }]
    })
      .select({
        _id: 1,
        deviceId: 1,
        customerId: 1,
        numMachines: 1,
        frequency: 1,
        ethIp: 1,
        ethGw: 1,
        ethMask: 1,
        location: 1,
        status: 1,
        linkedAt: 1,
        unlinkedAt: 1,
        notes: 1,
        createdAt: 1,
        updatedAt: 1
      })
      .populate({ path: 'customerId', select: '_id companyName' })
      .lean();
    const machines = await Machines.find({
      isdeleted: { $ne: true },
      $or: [{ deviceRef: device._id }, { deviceId: device.deviceId }]
    })
      .select({
        _id: 1,
        name: 1,
        location: 1,
        description: 1,
        maxCapacity: 1,
        unit: 1,
        imagePath: 1,
        deviceId: 1,
        deviceRef: 1,
        frequency: 1,
        status: 1,
        createdAt: 1,
        updatedAt: 1
      })
      .lean();
    const data = {
      device,
      link: link || null,
      machines: machines || [],
      meta: {
        machinesCount: machines?.length || 0
      }
    };
    return res.status(200).json({ status: true, message: 'device details retrieved successfully', data });
  } catch (err) {
    return next(err);
  }
};

export default {
  adDevice: adDevice,
  listDevices: listDevices,
  editDevice: editDevice,
  deleteDevice: deleteDevice,
  mapDevice: mapDevice,
  listDevicesByCustomer: listDevicesByCustomer,
  handshakeDevice: handshakeDevice,
  downloadFile: downloadFile,
  listunprovisionedDevices: listunprovisionedDevices,
  deviceView: deviceView,
  deviceLogin: deviceLogin
};
