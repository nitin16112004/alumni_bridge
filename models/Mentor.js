const mongoose = require('mongoose');

const mentorSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    collegeId: { type: mongoose.Schema.Types.ObjectId, ref: 'College' },
    expertise: {
      type: [{ type: String, trim: true, maxlength: 80 }],
      validate: [value => value.length <= 20, 'Expertise cannot contain more than 20 items'],
      default: [],
    },
    company: { type: String, trim: true, maxlength: 150 },
    role: { type: String, trim: true, maxlength: 150 },
    yearsOfExperience: { type: Number, min: 0, max: 80, default: 0 },
    bio: { type: String, trim: true, maxlength: 2000 },
    availability: { type: Boolean, default: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

mentorSchema.index({ collegeId: 1, availability: 1 });
mentorSchema.index({ isActive: 1, company: 1 });

module.exports = mongoose.model('Mentor', mentorSchema);
