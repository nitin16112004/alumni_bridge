const mongoose = require('mongoose');

const conversationSchema = new mongoose.Schema(
  {
    participants: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }],
      validate: [
        value => value.length === 2 && new Set(value.map(String)).size === 2,
        'A conversation must contain two distinct participants',
      ],
      required: true,
    },
    participantKey: { type: String, unique: true, sparse: true, immutable: true },
    lastMessage: { type: String, trim: true, maxlength: 2000, default: '' },
    lastMessageAt: { type: Date },
  },
  { timestamps: true }
);

conversationSchema.pre('validate', function (next) {
  if (this.participants?.length === 2 && !this.participantKey) {
    this.participantKey = this.participants.map(String).sort().join(':');
  }
  next();
});

conversationSchema.index({ participants: 1 });
conversationSchema.index({ lastMessageAt: -1 });

module.exports = mongoose.model('Conversation', conversationSchema);
