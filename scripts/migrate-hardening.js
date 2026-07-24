require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const College = require('../models/College');
const Conversation = require('../models/Conversation');
const Discussion = require('../models/Discussion');
const Event = require('../models/Event');
const Job = require('../models/Job');
const Mentor = require('../models/Mentor');
const MentorshipRequest = require('../models/MentorshipRequest');
const Message = require('../models/Message');
const Notification = require('../models/Notification');
const Otp = require('../models/Otp');
const User = require('../models/User');

const models = [
  User,
  College,
  Conversation,
  Message,
  MentorshipRequest,
  Mentor,
  Event,
  Job,
  Discussion,
  Notification,
  Otp,
];

const collectDuplicateKeys = async (cursor, getKey) => {
  const firstIds = new Map();
  const duplicates = [];
  for await (const document of cursor) {
    const key = getKey(document);
    if (firstIds.has(key)) duplicates.push({ key, ids: [firstIds.get(key), document._id] });
    else firstIds.set(key, document._id);
  }
  return duplicates;
};

const run = async () => {
  if (process.env.CONFIRM_HARDENING_MIGRATION !== '1') {
    throw new Error('Set CONFIRM_HARDENING_MIGRATION=1 after taking a database backup');
  }
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required');

  await mongoose.connect(process.env.MONGO_URI, { autoIndex: false });

  const duplicateConversations = await collectDuplicateKeys(
    Conversation.find({
      'participants.1': { $exists: true },
      'participants.2': { $exists: false },
    }).select('_id participants').lean().cursor(),
    document => document.participants.map(String).sort().join(':')
  );
  if (duplicateConversations.length) {
    throw new Error(
      `Resolve ${duplicateConversations.length} duplicate conversation participant pairs before migration`
    );
  }

  const duplicateMentorships = await collectDuplicateKeys(
    MentorshipRequest.find({ status: { $in: ['pending', 'accepted'] } })
      .select('_id studentId mentorId')
      .lean()
      .cursor(),
    document => `${document.studentId}:${document.mentorId}`
  );
  if (duplicateMentorships.length) {
    throw new Error(
      `Resolve ${duplicateMentorships.length} duplicate active mentorship pairs before migration`
    );
  }

  await User.updateMany(
    { approvalStatus: { $exists: false } },
    [{ $set: { approvalStatus: { $cond: ['$isApproved', 'approved', 'pending'] } } }]
  );
  await Event.updateMany(
    { organizerModel: { $exists: false } },
    { $set: { organizerModel: 'User' } }
  );

  const conversations = Conversation.find({
    participantKey: { $exists: false },
    'participants.1': { $exists: true },
    'participants.2': { $exists: false },
  }).select('_id participants').lean().cursor();
  for await (const conversation of conversations) {
    const participantKey = conversation.participants.map(String).sort().join(':');
    await Conversation.updateOne({ _id: conversation._id }, { $set: { participantKey } });
  }

  const mentorships = MentorshipRequest.find({
    status: { $in: ['pending', 'accepted'] },
    activeKey: { $exists: false },
  }).select('_id studentId mentorId').lean().cursor();
  for await (const request of mentorships) {
    await MentorshipRequest.updateOne(
      { _id: request._id },
      { $set: { activeKey: `${request.studentId}:${request.mentorId}` } }
    );
  }
  await MentorshipRequest.updateMany(
    { status: 'rejected', activeKey: { $exists: true } },
    { $unset: { activeKey: 1 } }
  );

  const otpGroups = await Otp.aggregate([
    { $sort: { createdAt: -1 } },
    { $group: { _id: { email: '$email', purpose: '$purpose' }, ids: { $push: '$_id' } } },
  ]);
  const staleOtpIds = otpGroups.flatMap(group => group.ids.slice(1));
  if (staleOtpIds.length) await Otp.deleteMany({ _id: { $in: staleOtpIds } });

  for (const Model of models) await Model.createIndexes();
  console.log('Hardening migration and index creation completed');
};

run()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
