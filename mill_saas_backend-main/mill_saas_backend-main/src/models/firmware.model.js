import mongoose from 'mongoose';

const FirmwareSchema = new mongoose.Schema(
  {
    modelNumber: { type: String, required: true, index: true },
    version: { type: String, required: true, index: true },
    s3Key: { type: String, required: true, unique: true },
    fileUrl: { type: String, required: true },
    contentType: { type: String, default: 'application/octet-stream' },
    notes: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'adminuser', default: null },
    isdeleted: { type: Boolean, default: false, index: true }
  },
  { timestamps: true }
);

// one version per modelNumber
FirmwareSchema.index({ modelNumber: 1, version: 1 }, { unique: true, partialFilterExpression: { isdeleted: false } });

const Firmware = mongoose.model('firmware', FirmwareSchema);
export default Firmware;
