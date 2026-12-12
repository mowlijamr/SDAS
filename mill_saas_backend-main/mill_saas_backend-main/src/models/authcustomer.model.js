import mongoose from 'mongoose';

const token1Schema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, required: true, ref: 'customeruser' },
  token: { type: String, required: true },
  expiresAt: { type: Date, required: true }
});

token1Schema.index({ token: 1 });
token1Schema.index({ expiresAt: 1 }, { expireAfterSeconds: 604800 });

const cusToken = mongoose.model('authtrackcus', token1Schema);

export default cusToken;
