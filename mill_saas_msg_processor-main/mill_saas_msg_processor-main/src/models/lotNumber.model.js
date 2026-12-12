import mongoose from 'mongoose';

const LOT_STATUS = ['Active', 'Inactive'];

const LotNumberSchema = new mongoose.Schema(
  {
    customerId: { type: String, required: true, index: true, trim: true },
    lotNumber: { type: String, required: true, trim: true },
    status: { type: String, enum: LOT_STATUS, default: 'Active', index: true },
    yield: { type: Number, default: null },
    activatedAt: { type: Date, default: () => new Date() },
    inactivatedAt: { type: Date, default: null },
    isdeleted: { type: Boolean, default: false, index: true },
    createdBy: { type: String, default: null, ref: 'user' },
    updatedBy: { type: String, default: null, ref: 'user' }
  },
  { timestamps: true }
);

LotNumberSchema.pre('validate', function (next) {
  if (this.lotNumber) this.lotNumber = String(this.lotNumber).trim().toUpperCase();
  if (this.customerId) this.customerId = String(this.customerId).trim();
  next();
});

LotNumberSchema.index({ customerId: 1, lotNumber: 1, isdeleted: 1 }, { unique: true, partialFilterExpression: { isdeleted: false } });

const LotNumber = mongoose.model('LotNumber', LotNumberSchema);
export default LotNumber;
