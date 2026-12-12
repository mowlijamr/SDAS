import mongoose from 'mongoose';

const MachineLotConfigSchema = new mongoose.Schema(
  {
    customerId: { type: String, required: true, index: true },
    machineId: { type: String, required: true, index: true },
    deviceId: { type: String, required: true, index: true },
    lotNumber: { type: String, required: true },
    isdeleted: { type: Boolean, default: false, index: true },
    createdBy: { type: String, default: null, ref: 'user' },
    updatedBy: { type: String, default: null, ref: 'user' }
  },
  { timestamps: true }
);

MachineLotConfigSchema.index({ customerId: 1, machineId: 1, lotNumber: 1, isdeleted: 1 }, { unique: true, partialFilterExpression: { isdeleted: false } });

const MachineLotConfig = mongoose.model('MachineLotNmber', MachineLotConfigSchema);

export default MachineLotConfig;
