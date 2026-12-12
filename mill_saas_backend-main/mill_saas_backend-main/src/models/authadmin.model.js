import mongoose from 'mongoose';

const tokenSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, required: true, ref: 'adminuser' },
  token: { type: String, required: true },
  expiresAt: { type: Date, required: true }
});

tokenSchema.index({ token: 1 });
tokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 604800 });

const Token = mongoose.model('authtrackadmin', tokenSchema);

export default Token;
