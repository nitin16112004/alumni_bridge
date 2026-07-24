const Mentor = require('../models/Mentor');
const MentorshipRequest = require('../models/MentorshipRequest');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { createNotificationSafely } = require('../services/notificationService');
const { assertObjectId, optionalString, parsePagination } = require('../utils/validation');

exports.sendRequest = asyncHandler(async (req, res) => {
  const { mentorId } = req.body;
  assertObjectId(mentorId, 'mentorId');
  const message = optionalString(req.body.message, 'Message', { max: 1000 });

  const mentor = await Mentor.findOne({ _id: mentorId, isActive: true, availability: true })
    .populate('userId', 'name isApproved approvalStatus collegeId');
  if (!mentor?.userId) throw new ApiError(404, 'Mentor not found or unavailable');
  if (!mentor.userId.isApproved || mentor.userId.approvalStatus === 'rejected') {
    throw new ApiError(403, 'Mentor is not approved');
  }
  if (
    !req.user.collegeId
    || !mentor.collegeId
    || String(req.user.collegeId) !== String(mentor.collegeId)
  ) {
    throw new ApiError(403, 'Mentorship is limited to your college');
  }

  const existing = await MentorshipRequest.findOne({
    studentId: req.user._id,
    mentorId,
    status: { $in: ['pending', 'accepted'] },
  });
  if (existing) {
    throw new ApiError(
      409,
      existing.status === 'accepted' ? 'Already connected with this mentor' : 'Request already pending'
    );
  }

  let request;
  try {
    request = await MentorshipRequest.create({
      studentId: req.user._id,
      mentorId,
      message,
      activeKey: `${req.user._id}:${mentorId}`,
    });
  } catch (error) {
    if (error.code === 11000) throw new ApiError(409, 'Request already pending or accepted');
    throw error;
  }

  await createNotificationSafely({
    userId: mentor.userId._id,
    type: 'mentorship',
    message: `${req.user.name} sent you a mentorship request`,
    link: '/alumni/requests',
  }, req.app.get('io'));
  res.status(201).json(request);
});

exports.getSentRequests = asyncHandler(async (req, res) => {
  const { limit, skip } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 100 });
  const requests = await MentorshipRequest.find({ studentId: req.user._id })
    .populate({ path: 'mentorId', populate: { path: 'userId', select: 'name profilePhoto' } })
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit);
  res.json(requests);
});

exports.getReceivedRequests = asyncHandler(async (req, res) => {
  const mentor = await Mentor.findOne({ userId: req.user._id });
  if (!mentor) throw new ApiError(404, 'No mentor profile found');
  const { limit, skip } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 100 });
  const requests = await MentorshipRequest.find({ mentorId: mentor._id })
    .populate('studentId', 'name email profilePhoto bio skills')
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit);
  res.json(requests);
});

exports.respondToRequest = asyncHandler(async (req, res) => {
  assertObjectId(req.params.requestId, 'request id');
  const { status } = req.body;
  if (!['accepted', 'rejected'].includes(status)) {
    throw new ApiError(400, 'Status must be accepted or rejected');
  }

  const mentor = await Mentor.findOne({ userId: req.user._id });
  if (!mentor) throw new ApiError(404, 'No mentor profile found');

  const existing = await MentorshipRequest.findById(req.params.requestId);
  if (!existing) throw new ApiError(404, 'Request not found');
  if (String(existing.mentorId) !== String(mentor._id)) throw new ApiError(403, 'Access denied');
  if (existing.status !== 'pending') {
    throw new ApiError(409, 'Mentorship request is no longer pending');
  }

  const update = status === 'rejected'
    ? { $set: { status }, $unset: { activeKey: 1 } }
    : { $set: { status, activeKey: `${existing.studentId}:${mentor._id}` } };
  let request;
  try {
    request = await MentorshipRequest.findOneAndUpdate(
      { _id: existing._id, mentorId: mentor._id, status: 'pending' },
      update,
      { new: true, runValidators: true }
    );
  } catch (error) {
    if (error.code === 11000) throw new ApiError(409, 'An active mentorship already exists');
    throw error;
  }
  if (!request) throw new ApiError(409, 'Mentorship request is no longer pending');

  const message = status === 'accepted'
    ? `${req.user.name} accepted your mentorship request!`
    : `${req.user.name} declined your mentorship request.`;
  await createNotificationSafely({
    userId: request.studentId,
    type: 'mentorship',
    message,
    link: '/mentorship',
  }, req.app.get('io'));
  res.json(request);
});
