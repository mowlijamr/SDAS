import mongoose from 'mongoose';

const sdCardReadingSchema = new mongoose.Schema(
  {
    customerId: { type: String, required: true, index: true },
    machineId: { type: String, required: true, index: true },
    timestamp: { type: Date, required: true, index: true },
    lotNumber: { type: String, default: null },
    liveWeight: { type: Number, default: null },
    accumulatedWeight: { type: Number, default: null },
    setValue: { type: Number, default: null },
    recordHash: { type: String, required: true },
    sourceFile: { type: String, default: 'gateway-export' }
  },
  { timestamps: true }
);

sdCardReadingSchema.index({ customerId: 1, machineId: 1, timestamp: 1 });
sdCardReadingSchema.index({ customerId: 1, machineId: 1, recordHash: 1 }, { unique: true });

export default mongoose.model('SdCardReading', sdCardReadingSchema);
