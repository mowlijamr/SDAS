import mongoose from 'mongoose';

const STATUS = ['Created', 'Provisioned'];

const IoTSubSchema = new mongoose.Schema(
  {
    thingName: { type: String, trim: true },
    endpoint: { type: String, trim: true },
    policyName: { type: String, trim: true },
    certificateId: { type: String, trim: true, index: true },
    certificateArn: { type: String, trim: true },
    keyStore: {
      certPemPath: { type: String, trim: true },
      privateKeyPath: { type: String, trim: true },
      rootCaPath: { type: String, trim: true }
    },
    topics: {
      telemetryPub: { type: String, trim: true },
      cmdSub: { type: String, trim: true }
    }
  },
  { _id: false }
);

const DeviceSchema = new mongoose.Schema(
  {
    deviceId: { type: String, required: true },
    serialNumber: { type: String, required: true, trim: true, maxlength: 64, unique: true },
    modelNumber: { type: String, required: true, trim: true, maxlength: 64 },
    softwareVersion: {
      type: String,
      required: true,
      trim: true,
      match: /^v?\d+(\.\d+){0,2}$/i
    },
    hardwareVersion: { type: String, trim: true, maxlength: 32 },
    eolfDate: { type: Date, default: null },
    description: { type: String, trim: true, maxlength: 500, default: '' },
    status: { type: String, enum: STATUS, default: 'Created', index: true },
    bulkUpdate: { type: Boolean, default: false },
    iotdata: { type: IoTSubSchema, default: undefined },
    isdeleted: { type: Boolean, default: false },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'adminuser' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'adminuser' }
  },
  { timestamps: true }
);

DeviceSchema.index({ _id: 1, isdeleted: 1 });
DeviceSchema.index({ deviceId: 1, isdeleted: 1 }, { unique: true });
DeviceSchema.index({ serialNumber: 1 }, { unique: true, partialFilterExpression: { isdeleted: false } });

const Devices = mongoose.model('Device', DeviceSchema);

export default Devices;
