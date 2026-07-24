const mongoose = require('mongoose');

const otpSchema = new mongoose.Schema({
  email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
  otp: { type: String, required: true },
  purpose: { type: String, enum: ['verification', 'password-reset'], default: 'verification' },
  expiresAt: { type: Date, required: true },
  used: { type: Boolean, default: false },
  attempts: { type: Number, default: 0, min: 0, max: 5 },
  lastSentAt: { type: Date, required: true, default: Date.now },
}, { timestamps: true });

otpSchema.index({ email: 1, purpose: 1 }, { unique: true });
otpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('Otp', otpSchema);
