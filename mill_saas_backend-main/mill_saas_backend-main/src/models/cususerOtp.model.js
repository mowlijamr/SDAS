import mongoose from 'mongoose';

const UserOtpSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, index: true, lowercase: true, trim: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'customeruser', required: true },
    code: { type: String, required: true },
    purpose: {
      type: String,
      enum: ['forgot-password'],
      default: 'forgot-password'
    },
    expiresAt: { type: Date, required: true },
    used: { type: Boolean, default: false },
    attempts: { type: Number, default: 0 },
    isdeleted: { type: Boolean, default: false }
  },
  { timestamps: true }
);

UserOtpSchema.index({ email: 1, purpose: 1, createdAt: -1 });

const UserOtp = mongoose.model('cususerotp', UserOtpSchema);
export default UserOtp;
