import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'customer', required: true },
    name: { type: String, required: true, trim: true, minlength: 2 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: [/.+@.+\..+/, 'Please enter a valid email address']
    },
    phone: {
      type: String,
      required: true,
      unique: true,
      match: [/^\+?[1-9]\d{1,14}$/, 'Please enter a valid phone number']
    },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['admin', 'worker'], default: 'worker' },
    machineIds: { type: [String], default: [] },
    status: {
      type: String,
      enum: ['active', 'inactive', 'suspended'],
      default: 'active'
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'adminuser' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'adminuser' },
    isdeleted: { type: Boolean, default: false }
  },
  { timestamps: true }
);

userSchema.index({ _id: 1, isdeleted: 1 });

const CustomerUser = mongoose.model('customeruser', userSchema);

export default CustomerUser;
