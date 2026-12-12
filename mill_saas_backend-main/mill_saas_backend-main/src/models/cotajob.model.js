import mongoose from 'mongoose';

const JOB_STATUS = ['queued', 'running', 'passed', 'failed', 'cancelled', 'timeout'];

const MachineSnapshotSchema = new mongoose.Schema(
  {
    machineId: { type: String, required: true },
    name: { type: String, default: '' },
    host: { type: String, required: true },
    port: { type: Number, required: true },
    functionBlocks: {
      type: [
        {
          code: { type: Number, required: true },
          fields: {
            type: [
              {
                fieldName: {
                  type: String,
                  required: true,
                  trim: true,
                  enum: ['liveWeight', 'accumulatedWeight', 'setValue', 'lotNumber']
                },
                startAddress: { type: Number, required: true, min: 0, max: 999999 },
                count: { type: Number, required: true, min: 1, max: 125 },
                logic: {
                  type: String,
                  required: true,
                  enum: ['addition', 'concatenation', 'concatenationSigned'],
                  default: 'addition'
                }
              }
            ],
            default: []
          }
        }
      ],
      default: []
    }
  },
  { _id: false }
);

const CotaJobSchema = new mongoose.Schema(
  {
    jobId: { type: String, required: true, unique: true },
    customerId: { type: String, required: true, index: true },
    deviceId: { type: String, required: true, index: true },
    machineIds: { type: [String], default: [], index: true },
    machinesSnapshot: { type: [MachineSnapshotSchema], default: [] },
    numMachines: { type: Number, default: 0 },
    status: { type: String, enum: JOB_STATUS, default: 'queued', index: true },
    result: {
      ok: { type: Boolean, default: null },
      message: { type: String, default: '' },
      firstSample: { type: mongoose.Schema.Types.Mixed, default: null },
      samplesCount: { type: Number, default: 0 }
    },
    artifacts: {
      reportPath: { type: String, default: null },
      logsPath: { type: String, default: null }
    },
    queuedAt: { type: Date, default: Date.now },
    startedAt: { type: Date, default: null },
    finishedAt: { type: Date, default: null },
    retries: { type: Number, default: 0, min: 0 },
    triggeredBy: { type: String, default: null, ref: 'user' },
    isdeleted: { type: Boolean, default: false, index: true }
  },
  { timestamps: true }
);

CotaJobSchema.index({ customerId: 1, deviceId: 1, status: 1 }, { unique: true, partialFilterExpression: { status: 'queued', isdeleted: false } });
CotaJobSchema.index({ tenantId: 1, machineId: 1, status: 1, queuedAt: -1 });
CotaJobSchema.index({ tenantId: 1, deviceId: 1, queuedAt: -1 });

const CotaJob = mongoose.model('cota_job', CotaJobSchema);

export default CotaJob;
