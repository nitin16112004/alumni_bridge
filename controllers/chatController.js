const Conversation = require('../models/Conversation');
const Mentor = require('../models/Mentor');
const MentorshipRequest = require('../models/MentorshipRequest');
const Message = require('../models/Message');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { createNotification } = require('../services/notificationService');
const {
  assertObjectId,
  parsePagination,
  requireString,
} = require('../utils/validation');

const isParticipant = (conversation, userId) => (
  conversation.participants.some((participant) => String(participant._id || participant) === String(userId))
);

const getAuthorizedConversation = async (conversationId, userId) => {
  assertObjectId(conversationId, 'conversation id');
  const conversation = await Conversation.findById(conversationId);
  if (!conversation) throw new ApiError(404, 'Conversation not found');
  if (!isParticipant(conversation, userId)) throw new ApiError(403, 'Access denied');
  return conversation;
};

const assertAcceptedMentorship = async (currentUser, participant) => {
  const roles = new Set([currentUser.role, participant.role]);
  if (roles.size !== 2 || !roles.has('student') || !roles.has('alumni')) {
    throw new ApiError(403, 'Chat requires an accepted student-alumni mentorship');
  }
  if (
    !currentUser.collegeId
    || !participant.collegeId
    || String(currentUser.collegeId) !== String(participant.collegeId)
  ) {
    throw new ApiError(403, 'Chat is limited to your college');
  }

  const student = currentUser.role === 'student' ? currentUser : participant;
  const alumni = currentUser.role === 'alumni' ? currentUser : participant;
  const mentor = await Mentor.findOne({ userId: alumni._id, isActive: true });
  if (!mentor) throw new ApiError(403, 'An active mentor profile is required');

  const accepted = await MentorshipRequest.exists({
    studentId: student._id,
    mentorId: mentor._id,
    status: 'accepted',
  });
  if (!accepted) throw new ApiError(403, 'An accepted mentorship is required to start chat');
};

exports.getConversations = asyncHandler(async (req, res) => {
  const { limit, skip } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 100 });
  const conversations = await Conversation.find({ participants: req.user._id })
    .populate('participants', 'name profilePhoto role')
    .sort({ lastMessageAt: -1, updatedAt: -1 })
    .skip(skip)
    .limit(limit);
  res.json(conversations);
});

exports.startConversation = asyncHandler(async (req, res) => {
  const { participantId } = req.body;
  assertObjectId(participantId, 'participantId');
  if (String(participantId) === String(req.user._id)) {
    throw new ApiError(400, 'Cannot start a conversation with yourself');
  }

  const participant = await User.findById(participantId)
    .select('name profilePhoto role collegeId isApproved approvalStatus');
  if (!participant) throw new ApiError(404, 'Participant not found');
  if (!participant.isApproved || participant.approvalStatus === 'rejected') {
    throw new ApiError(403, 'Participant is not approved');
  }
  await assertAcceptedMentorship(req.user, participant);

  const participantKey = [String(req.user._id), String(participant._id)].sort().join(':');
  let created = false;
  let conversation = await Conversation.findOne({
    participants: { $all: [req.user._id, participant._id], $size: 2 },
  });

  if (!conversation) {
    created = true;
    try {
      conversation = await Conversation.findOneAndUpdate(
        { participantKey },
        {
          $setOnInsert: {
            participantKey,
            participants: [req.user._id, participant._id],
          },
        },
        { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
      );
    } catch (error) {
      if (error.code !== 11000) throw error;
      conversation = await Conversation.findOne({ participantKey });
    }
  }

  if (!conversation) throw new ApiError(409, 'Conversation could not be created');
  await conversation.populate('participants', 'name profilePhoto role');
  res.status(created ? 201 : 200).json(conversation);
});

exports.getMessages = asyncHandler(async (req, res) => {
  const conversation = await getAuthorizedConversation(req.params.id, req.user._id);
  const { limit, skip } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 100 });
  const messages = await Message.find({ conversationId: conversation._id })
    .populate('senderId', 'name profilePhoto')
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit);
  res.json(messages.reverse());
});

exports.sendMessage = asyncHandler(async (req, res) => {
  const content = requireString(req.body.content, 'Message', { max: 2000 });
  const conversation = await getAuthorizedConversation(req.params.id, req.user._id);

  const message = await Message.create({
    conversationId: conversation._id,
    senderId: req.user._id,
    content,
    readBy: [req.user._id],
  });
  await message.populate('senderId', 'name profilePhoto');

  conversation.lastMessage = content;
  conversation.lastMessageAt = new Date();
  await conversation.save();

  const io = req.app.get('io');
  if (io) io.to(`conv_${conversation._id}`).emit('receive-message', message);

  const recipientId = conversation.participants.find(
    participant => String(participant) !== String(req.user._id)
  );
  if (recipientId) {
    try {
      await createNotification({
        userId: recipientId,
        type: 'message',
        message: `New message from ${req.user.name}`,
        link: '/chat',
      }, io);
    } catch (error) {
      console.error('Chat notification failed', { name: error.name, code: error.code });
    }
  }

  res.status(201).json(message);
});

exports.getAuthorizedConversation = getAuthorizedConversation;
exports.isParticipant = isParticipant;
