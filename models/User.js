const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Invalid email address'],
    },
    password: { type: String, required: true, minlength: 8, maxlength: 72, select: false },
    role: {
      type: String,
      enum: ['student', 'alumni', 'admin'],
      default: 'student',
    },
    collegeId: { type: mongoose.Schema.Types.ObjectId, ref: 'College' },
    isApproved: { type: Boolean, default: false },
    approvalStatus: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
      index: true,
    },
    isEmailVerified: { type: Boolean, default: false },
    graduationYear: { type: Number, min: 1950, max: 2100 },
    currentCompany: { type: String, trim: true, maxlength: 150 },
    currentRole: { type: String, trim: true, maxlength: 150 },
    skills: {
      type: [{ type: String, trim: true, maxlength: 80 }],
      validate: [value => value.length <= 30, 'Skills cannot contain more than 30 items'],
      default: [],
    },
    bio: { type: String, trim: true, maxlength: 2000 },
    profilePhoto: {
      type: String,
      trim: true,
      maxlength: 2048,
      validate: {
        validator: value => !value || /^https?:\/\//i.test(value),
        message: 'Profile photo must be an HTTP or HTTPS URL',
      },
    },
  },
  { timestamps: true }
);

userSchema.pre('save', async function (next) {
  if (this.isModified('approvalStatus')) this.isApproved = this.approvalStatus === 'approved';
  if (this.isModified('isApproved') && this.isApproved) this.approvalStatus = 'approved';
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, parseInt(process.env.BCRYPT_SALT_ROUNDS) || 12);
  next();
});

userSchema.methods.comparePassword = async function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

userSchema.index({ collegeId: 1, approvalStatus: 1, role: 1 });
userSchema.index({ role: 1, isApproved: 1 });

module.exports = mongoose.model('User', userSchema);
