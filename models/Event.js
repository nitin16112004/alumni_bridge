const mongoose = require('mongoose');

const eventSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, minlength: 3, maxlength: 200 },
    description: { type: String, required: true, trim: true, minlength: 3, maxlength: 5000 },
    organizer: {
      type: mongoose.Schema.Types.ObjectId,
      refPath: 'organizerModel',
      required: true,
    },
    organizerModel: {
      type: String,
      enum: ['User', 'College'],
      default: 'User',
      required: true,
    },
    collegeId: { type: mongoose.Schema.Types.ObjectId, ref: 'College' },
    date: { type: Date, required: true },
    location: { type: String, trim: true, maxlength: 300 },
    registrations: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  },
  { timestamps: true }
);

eventSchema.index({ collegeId: 1, date: 1 });
eventSchema.index({ date: 1 });

module.exports = mongoose.model('Event', eventSchema);
