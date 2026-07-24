const Event = require('../models/Event');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { fanOutNotifications } = require('../services/notificationService');
const {
  assertObjectId,
  optionalString,
  requireString,
} = require('../utils/validation');

exports.listEvents = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.collegeId) {
    assertObjectId(req.query.collegeId, 'collegeId');
    filter.collegeId = req.query.collegeId;
  }
  const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 200);
  const events = await Event.find(filter)
    .populate('organizer', 'name profilePhoto')
    .sort({ date: 1 })
    .limit(limit);
  res.json(events);
});

exports.createEvent = asyncHandler(async (req, res) => {
  const title = requireString(req.body.title, 'Title', { min: 3, max: 200 });
  const description = requireString(req.body.description, 'Description', { min: 3, max: 5000 });
  const location = optionalString(req.body.location, 'Location', { max: 300 });
  const date = new Date(req.body.date);
  if (!req.body.date || Number.isNaN(date.getTime())) throw new ApiError(400, 'A valid event date is required');
  if (date <= new Date()) throw new ApiError(400, 'Event date must be in the future');

  let organizer;
  let organizerModel;
  let collegeId;
  if (req.entityType === 'college') {
    organizer = req.college._id;
    organizerModel = 'College';
    collegeId = req.college._id;
  } else {
    if (req.user.role !== 'alumni') throw new ApiError(403, 'Only alumni or colleges can create events');
    if (!req.user.isApproved || req.user.approvalStatus === 'rejected') {
      throw new ApiError(403, 'Approved alumni account required');
    }
    organizer = req.user._id;
    organizerModel = 'User';
    collegeId = req.user.collegeId || null;
  }

  const event = await Event.create({
    title,
    description,
    date,
    location,
    organizer,
    organizerModel,
    collegeId,
  });

  if (collegeId) {
    const members = await User.find({
      collegeId,
      isApproved: true,
      approvalStatus: { $ne: 'rejected' },
      ...(req.entityType === 'user' ? { _id: { $ne: req.user._id } } : {}),
    }).select('_id');
    await fanOutNotifications({
      users: members,
      type: 'event',
      message: `New event: ${title}`,
      link: '/events',
      io: req.app.get('io'),
    });
  }
  await event.populate('organizer', 'name profilePhoto');
  res.status(201).json(event);
});

exports.getEvent = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id, 'event id');
  const event = await Event.findById(req.params.id)
    .populate('organizer', 'name profilePhoto currentRole')
    .populate('registrations', 'name profilePhoto');
  if (!event) throw new ApiError(404, 'Event not found');
  res.json(event);
});

exports.registerForEvent = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id, 'event id');
  const existing = await Event.findById(req.params.id).select('date collegeId registrations');
  if (!existing) throw new ApiError(404, 'Event not found');
  if (existing.date <= new Date()) throw new ApiError(409, 'Cannot register for a past event');
  if (
    existing.collegeId
    && (!req.user.collegeId || String(existing.collegeId) !== String(req.user.collegeId))
  ) {
    throw new ApiError(403, 'This event is limited to your college');
  }
  if (existing.registrations.some(id => String(id) === String(req.user._id))) {
    throw new ApiError(409, 'Already registered');
  }

  const event = await Event.findOneAndUpdate(
    {
      _id: existing._id,
      date: { $gt: new Date() },
      registrations: { $ne: req.user._id },
    },
    { $addToSet: { registrations: req.user._id } },
    { new: true, runValidators: true }
  );
  if (!event) throw new ApiError(409, 'Event registration could not be completed');
  res.json({ success: true, message: 'Registered successfully', count: event.registrations.length });
});
