import mongoose from 'mongoose';

const DeviceLinkSchema = new mongoose.Schema(
  {
    deviceRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Device', required: true, index: true },
    deviceId: { type: String, required: true },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'customer', required: true, index: true },
    numMachines: { type: Number, required: true, min: 1 },
    frequency: { type: Number, required: true, min: 1 },
    location: { type: String, required: true, index: true },
    ethIp: { type: String, required: false, trim: true, default: null },
    ethGw: { type: String, required: false, trim: true, default: null },
    ethMask: { type: String, required: false, trim: true, default: null },
    status: {
      type: String,
      enum: ['linked', 'active', 'suspended', 'unlinked'],
      default: 'linked',
      index: true
    },
    linkedAt: { type: Number, default: () => Date.now() },
    unlinkedAt: { type: Number, default: null },
    notes: { type: String, default: null },
    isdeleted: { type: Boolean, default: false, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'adminuser', default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'adminuser', default: null }
  },
  { timestamps: true }
);

DeviceLinkSchema.index({ tenantId: 1, deviceRef: 1, status: 1 });

const DevicesMap = mongoose.model('DeviceLink', DeviceLinkSchema);

export default DevicesMap;
