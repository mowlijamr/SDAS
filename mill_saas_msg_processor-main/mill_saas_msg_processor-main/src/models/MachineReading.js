import mongoose from 'mongoose';

const MachineReadingSchema = new mongoose.Schema(
  {
    sourceMsg: { type: Object, required: true, index: true },
    deviceId: { type: String, required: true, index: true },
    machineId: { type: String, required: true, index: true },
    deviceTimestampRaw: { type: Number, default: null },
    liveWeight: { type: Number, required: true, default: null },
    accumulatedWeight: { type: Number, required: true },
    setValue: { type: String, default: null },
    lotNumber: { type: String, default: null }
  },
  { timestamps: true }
);

MachineReadingSchema.index({ 'sourceMsg.messageId': 1, 'sourceMsg.itemIndex': 1, deviceId: 1, machineId: 1 }, { unique: true, name: 'uniq_msg_item_device_machine' });
MachineReadingSchema.index({ deviceId: 1, machineId: 1, createdAt: -1 });
MachineReadingSchema.index({ machineId: 1, deviceTimestampRaw: -1 }, { name: 'idx_machine_ts' });

const DeviceData = mongoose.model('MachineReading', MachineReadingSchema);

export default DeviceData;
