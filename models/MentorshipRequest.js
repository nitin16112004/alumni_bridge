const mongoose = require('mongoose');

const mentorshipRequestSchema = new mongoose.Schema(
  {
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    mentorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Mentor', required: true },
    status: { type: String, enum: ['pending', 'accepted', 'rejected'], default: 'pending' },
    message: { type: String, trim: true, maxlength: 1000 },
    activeKey: { type: String, unique: true, sparse: true },
  },
  { timestamps: true }
);

mentorshipRequestSchema.pre('validate', function (next) {
  this.activeKey = ['pending', 'accepted'].includes(this.status)
    ? `${this.studentId}:${this.mentorId}`
    : undefined;
  next();
});

mentorshipRequestSchema.index({ studentId: 1, mentorId: 1, status: 1 });
mentorshipRequestSchema.index({ mentorId: 1, status: 1 });

module.exports = mongoose.model('MentorshipRequest', mentorshipRequestSchema);
