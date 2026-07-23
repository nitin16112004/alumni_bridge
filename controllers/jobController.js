const Job = require('../models/Job');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { fanOutNotifications } = require('../services/notificationService');
const {
  assertObjectId,
  escapeRegex,
  optionalUrl,
  parsePagination,
  requireString,
  stringArray,
} = require('../utils/validation');

const validateJobFields = (body, { partial = false } = {}) => {
  const updates = {};
  const requiredString = (field, label, options) => {
    if (!partial || body[field] !== undefined) {
      updates[field] = requireString(body[field], label, options);
    }
  };
  requiredString('title', 'Title', { min: 2, max: 200 });
  requiredString('company', 'Company', { min: 2, max: 200 });
  requiredString('description', 'Description', { min: 10, max: 10000 });

  if (!partial || body.type !== undefined) {
    const type = body.type || 'job';
    if (!['job', 'internship'].includes(type)) {
      throw new ApiError(400, 'Type must be job or internship');
    }
    updates.type = type;
  }
  if (body.skills !== undefined) {
    updates.skills = stringArray(body.skills, 'Skills', { maxItems: 30, maxLength: 80 });
  }
  if (body.applyLink !== undefined) updates.applyLink = optionalUrl(body.applyLink, 'Apply link');
  if (partial && body.isActive !== undefined) {
    if (typeof body.isActive !== 'boolean') throw new ApiError(400, 'isActive must be a boolean');
    updates.isActive = body.isActive;
  }
  return updates;
};

exports.listJobs = asyncHandler(async (req, res) => {
  const { type, skill, collegeId, search, q } = req.query;
  const { limit, skip } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 100 });
  const filter = { isActive: true };
  if (type) {
    if (!['job', 'internship'].includes(type)) throw new ApiError(400, 'Invalid job type');
    filter.type = type;
  }
  if (collegeId) {
    assertObjectId(collegeId, 'collegeId');
    filter.collegeId = collegeId;
  }
  if (skill) filter.skills = new RegExp(escapeRegex(String(skill).slice(0, 80)), 'i');
  const term = search || q;
  if (term) {
    const regex = new RegExp(escapeRegex(String(term).slice(0, 100)), 'i');
    filter.$or = [{ title: regex }, { company: regex }, { description: regex }];
  }

  const jobs = await Job.find(filter)
    .populate('postedBy', 'name profilePhoto currentRole')
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit);
  res.json(jobs);
});

exports.createJob = asyncHandler(async (req, res) => {
  const fields = validateJobFields(req.body);
  const job = await Job.create({
    ...fields,
    postedBy: req.user._id,
    collegeId: req.user.collegeId || null,
  });

  if (req.user.collegeId) {
    const students = await User.find({
      collegeId: req.user.collegeId,
      role: 'student',
      isApproved: true,
      approvalStatus: { $ne: 'rejected' },
    }).select('_id');
    await fanOutNotifications({
      users: students,
      type: 'job',
      message: `New ${job.type} opportunity: ${job.title} at ${job.company}`,
      link: '/jobs',
      io: req.app.get('io'),
    });
  }
  res.status(201).json(job);
});

exports.getJob = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id, 'job id');
  const job = await Job.findById(req.params.id)
    .populate('postedBy', 'name profilePhoto currentRole currentCompany');
  if (!job) throw new ApiError(404, 'Job not found');
  res.json(job);
});

exports.updateJob = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id, 'job id');
  const updates = validateJobFields(req.body, { partial: true });
  const job = await Job.findOneAndUpdate(
    { _id: req.params.id, postedBy: req.user._id },
    { $set: updates },
    { new: true, runValidators: true }
  );
  if (!job) throw new ApiError(404, 'Job not found');
  res.json(job);
});

exports.deleteJob = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id, 'job id');
  const job = await Job.findOneAndDelete({ _id: req.params.id, postedBy: req.user._id });
  if (!job) throw new ApiError(404, 'Job not found');
  res.json({ success: true, message: 'Job deleted' });
});
