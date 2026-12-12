import mongoose from 'mongoose';

const locationSchema = new mongoose.Schema(
  {
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'customer', required: true },
    locationName: { type: String, unique: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'adminuser' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'adminuser' },
    isdeleted: { type: Boolean, default: false }
  },
  { timestamps: true }
);

locationSchema.index({ customerId: 1, isdeleted: 1 });

const Location = mongoose.model('location', locationSchema);
export default Location;
