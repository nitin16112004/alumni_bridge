const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const collegeSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 150 },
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
    domain: { type: String, trim: true, lowercase: true, maxlength: 255 },
    isEmailVerified: { type: Boolean, default: false },
    logo: {
      type: String,
      trim: true,
      maxlength: 2048,
      validate: {
        validator: value => !value || /^https?:\/\//i.test(value),
        message: 'Logo must be an HTTP or HTTPS URL',
      },
    },
    pendingUsers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    approvedAlumni: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    approvedStudents: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  },
  { timestamps: true }
);

collegeSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, parseInt(process.env.BCRYPT_SALT_ROUNDS) || 12);
  next();
});

collegeSchema.methods.comparePassword = async function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

collegeSchema.index({ name: 1 });

module.exports = mongoose.model('College', collegeSchema);
