import mongoose from 'mongoose';

const FOTA_STATUS = ['queued', 'running', 'passed', 'failed', 'cancelled', 'timeout'];

const FotaJobSchema = new mongoose.Schema(
  {
    jobId: { type: String, required: true, unique: true }, // e.g., FJ20251107-00001
    customerId: { type: String, required: true, index: true },
    deviceId: { type: String, required: true, index: true },
    modelNumber: { type: String, required: true, index: true },
    version: { type: String, required: true },
    firmwareKey: { type: String, required: true },
    firmwareUrl: { type: String, required: true },
    status: { type: String, enum: FOTA_STATUS, default: 'queued', index: true },
    result: {
      ok: { type: Boolean, default: null },
      message: { type: String, default: '' },
      downloadedAt: { type: Date, default: null },
      installedAt: { type: Date, default: null }
    },
    queuedAt: { type: Date, default: Date.now },
    startedAt: { type: Date, default: null },
    finishedAt: { type: Date, default: null },
    triggeredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'adminuser', default: null },
    isdeleted: { type: Boolean, default: false, index: true }
  },
  { timestamps: true }
);

FotaJobSchema.index({ deviceId: 1, status: 1 }, { unique: true, partialFilterExpression: { status: 'queued', isdeleted: false } });
FotaJobSchema.index({ customerId: 1, deviceId: 1, status: 1, queuedAt: -1 });
FotaJobSchema.index({ firmwareKey: 1, deviceId: 1, status: 1 });

const FotaJob = mongoose.model('fota_job', FotaJobSchema);
export default FotaJob;
