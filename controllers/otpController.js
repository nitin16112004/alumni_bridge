const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const College = require('../models/College');
const Otp = require('../models/Otp');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { sendEmail, otpEmailHtml } = require('../utils/email');
const { requireEmail } = require('../utils/validation');

const MAX_ATTEMPTS = 5;
const VALID_PURPOSES = new Set(['verification', 'password-reset']);
const neutralMessage = 'If an eligible account exists, an OTP will be sent';

const generateOtp = () => crypto.randomInt(100000, 1000000).toString();
const expirationDate = () => new Date(
  Date.now() + (Number(process.env.OTP_EXPIRES_MIN) || 10) * 60 * 1000
);

const findAccount = async (email, includePassword = false) => {
  const selection = includePassword ? '+password' : undefined;
  const [user, college] = await Promise.all([
    selection ? User.findOne({ email }).select(selection) : User.findOne({ email }),
    selection ? College.findOne({ email }).select(selection) : College.findOne({ email }),
  ]);
  return user ? { account: user, entityType: 'user' } : college ? { account: college, entityType: 'college' } : null;
};

const issueOtp = async (email, purpose) => {
  const account = await findAccount(email);
  if (!account) return false;

  const existing = await Otp.findOne({ email, purpose });
  const cooldownMs = (Number(process.env.OTP_RESEND_COOLDOWN_SECONDS) || 60) * 1000;
  if (
    existing
    && !existing.used
    && existing.expiresAt > new Date()
    && Date.now() - existing.lastSentAt.getTime() < cooldownMs
  ) {
    return true;
  }

  const otp = generateOtp();
  const hashedOtp = await bcrypt.hash(otp, Number(process.env.BCRYPT_SALT_ROUNDS) || 12);
  const now = new Date();

  await Otp.findOneAndUpdate(
    { email, purpose },
    {
      $set: {
        otp: hashedOtp,
        expiresAt: expirationDate(),
        used: false,
        attempts: 0,
        lastSentAt: now,
      },
      $setOnInsert: { email, purpose },
    },
    { upsert: true, runValidators: true, setDefaultsOnInsert: true }
  );

  try {
    await sendEmail({
      to: email,
      subject: purpose === 'password-reset'
        ? 'Reset your password — Alumni Bridge'
        : 'Verify your email — Alumni Bridge',
      html: otpEmailHtml(otp, purpose === 'password-reset' ? 'password reset' : 'email verification'),
    });
  } catch (error) {
    await Otp.deleteOne({ email, purpose, otp: hashedOtp });
    throw new ApiError(503, 'Email service is temporarily unavailable');
  }
  return true;
};

const getOtpRecord = async (email, purpose) => {
  const record = await Otp.findOne({ email, purpose, used: false });
  if (!record) throw new ApiError(400, 'OTP is invalid, expired, or already used');
  if (record.expiresAt <= new Date()) {
    await Otp.deleteOne({ _id: record._id });
    throw new ApiError(400, 'OTP has expired');
  }
  if (record.attempts >= MAX_ATTEMPTS) {
    throw new ApiError(429, 'Maximum OTP verification attempts exceeded');
  }
  return record;
};

const verifyAndConsumeOtp = async (email, otp, purpose) => {
  if (!/^\d{6}$/.test(String(otp || ''))) throw new ApiError(400, 'OTP must be 6 digits');
  const record = await getOtpRecord(email, purpose);
  const valid = await bcrypt.compare(String(otp), record.otp);
  if (!valid) {
    const updated = await Otp.findOneAndUpdate(
      { _id: record._id, used: false, attempts: { $lt: MAX_ATTEMPTS } },
      { $inc: { attempts: 1 } },
      { new: true }
    );
    if (updated?.attempts >= MAX_ATTEMPTS) {
      throw new ApiError(429, 'Maximum OTP verification attempts exceeded');
    }
    throw new ApiError(400, 'Invalid OTP');
  }

  const consumed = await Otp.findOneAndUpdate(
    { _id: record._id, used: false, attempts: { $lt: MAX_ATTEMPTS }, expiresAt: { $gt: new Date() } },
    { $set: { used: true } },
    { new: true }
  );
  if (!consumed) throw new ApiError(409, 'OTP has already been used');
};

exports.sendOtp = asyncHandler(async (req, res) => {
  const email = requireEmail(req.body.email);
  const purpose = req.body.purpose || 'verification';
  if (!VALID_PURPOSES.has(purpose)) throw new ApiError(400, 'Invalid OTP purpose');
  await issueOtp(email, purpose);
  res.json({ success: true, message: neutralMessage });
});

exports.verifyOtp = asyncHandler(async (req, res) => {
  const email = requireEmail(req.body.email);
  const purpose = req.body.purpose || 'verification';
  if (!VALID_PURPOSES.has(purpose)) throw new ApiError(400, 'Invalid OTP purpose');

  await verifyAndConsumeOtp(email, req.body.otp, purpose);
  if (purpose === 'verification') {
    await Promise.all([
      User.updateOne({ email }, { $set: { isEmailVerified: true } }),
      College.updateOne({ email }, { $set: { isEmailVerified: true } }),
    ]);
  }
  res.json({ success: true, message: 'OTP verified successfully', verified: true });
});

exports.forgotPassword = asyncHandler(async (req, res) => {
  const email = requireEmail(req.body.email);
  await issueOtp(email, 'password-reset');
  res.json({ success: true, message: neutralMessage });
});

exports.resetPassword = asyncHandler(async (req, res) => {
  const email = requireEmail(req.body.email);
  const { newPassword } = req.body;
  if (typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 72) {
    throw new ApiError(400, 'Password must be between 8 and 72 characters');
  }

  const result = await findAccount(email, true);
  if (!result) throw new ApiError(400, 'OTP is invalid, expired, or already used');
  if (await result.account.comparePassword(newPassword)) {
    throw new ApiError(400, 'New password must differ from the current password');
  }

  await verifyAndConsumeOtp(email, req.body.otp, 'password-reset');
  result.account.password = newPassword;
  await result.account.save();
  res.json({ success: true, message: 'Password reset successfully' });
});

exports._private = { issueOtp, verifyAndConsumeOtp };
