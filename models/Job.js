const mongoose = require('mongoose');

const jobSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, minlength: 2, maxlength: 200 },
    company: { type: String, required: true, trim: true, minlength: 2, maxlength: 200 },
    description: { type: String, required: true, trim: true, minlength: 10, maxlength: 10000 },
    postedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    collegeId: { type: mongoose.Schema.Types.ObjectId, ref: 'College' },
    type: { type: String, enum: ['job', 'internship'], default: 'job' },
    skills: {
      type: [{ type: String, trim: true, maxlength: 80 }],
      validate: [value => value.length <= 30, 'Skills cannot contain more than 30 items'],
      default: [],
    },
    applyLink: {
      type: String,
      trim: true,
      maxlength: 2048,
      validate: {
        validator: value => !value || /^https?:\/\//i.test(value),
        message: 'Apply link must be an HTTP or HTTPS URL',
      },
    },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

jobSchema.index({ collegeId: 1, type: 1, createdAt: -1 });
jobSchema.index({ postedBy: 1, createdAt: -1 });
jobSchema.index({ isActive: 1, createdAt: -1 });

module.exports = mongoose.model('Job', jobSchema);
