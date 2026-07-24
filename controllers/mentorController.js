const Mentor = require('../models/Mentor');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const {
  assertObjectId,
  escapeRegex,
  optionalString,
  parsePagination,
  stringArray,
} = require('../utils/validation');

const validateMentorUpdates = (body) => {
  const updates = {};
  if (body.expertise !== undefined) {
    updates.expertise = stringArray(body.expertise, 'Expertise', { maxItems: 20, maxLength: 80 });
  }
  if (body.company !== undefined) updates.company = optionalString(body.company, 'Company', { max: 150 });
  if (body.role !== undefined) updates.role = optionalString(body.role, 'Role', { max: 150 });
  if (body.bio !== undefined) updates.bio = optionalString(body.bio, 'Bio', { max: 2000 });
  if (body.yearsOfExperience !== undefined) {
    const years = Number(body.yearsOfExperience);
    if (!Number.isFinite(years) || years < 0 || years > 80) {
      throw new ApiError(400, 'Years of experience must be between 0 and 80');
    }
    updates.yearsOfExperience = years;
  }
  for (const booleanField of ['availability', 'isActive']) {
    if (body[booleanField] !== undefined) {
      if (typeof body[booleanField] !== 'boolean') {
        throw new ApiError(400, `${booleanField} must be a boolean`);
      }
      updates[booleanField] = body[booleanField];
    }
  }
  return updates;
};

const populateMentor = (query, requireApproved = true) => query
  .populate({
    path: 'userId',
    select: 'name profilePhoto bio skills currentRole graduationYear role isApproved',
    ...(requireApproved ? { match: { isApproved: true, approvalStatus: { $ne: 'rejected' } } } : {}),
  })
  .populate('collegeId', 'name domain');

exports.listMentors = asyncHandler(async (req, res) => {
  const { expertise, company, collegeId } = req.query;
  const { limit, skip } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 100 });
  const filter = { isActive: true };
  if (collegeId) {
    assertObjectId(collegeId, 'collegeId');
    filter.collegeId = collegeId;
  }
  if (company) filter.company = new RegExp(escapeRegex(String(company).slice(0, 100)), 'i');
  if (expertise) {
    filter.expertise = { $in: [new RegExp(escapeRegex(String(expertise).slice(0, 100)), 'i')] };
  }

  const mentors = await populateMentor(
    Mentor.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit)
  );
  res.json(mentors.filter((mentor) => mentor.userId));
});

exports.getMentor = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id, 'mentor id');
  const mentor = await populateMentor(Mentor.findOne({ _id: req.params.id, isActive: true }));
  if (!mentor?.userId) throw new ApiError(404, 'Mentor not found');
  res.json(mentor);
});

exports.createMentor = asyncHandler(async (req, res) => {
  const updates = validateMentorUpdates(req.body);
  const mentor = await Mentor.findOneAndUpdate(
    { userId: req.user._id },
    {
      $set: { ...updates, collegeId: req.user.collegeId || null },
      $setOnInsert: { userId: req.user._id },
    },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
  );
  res.status(201).json(mentor);
});

exports.updateMentor = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id, 'mentor id');
  const updates = validateMentorUpdates(req.body);
  const mentor = await Mentor.findOneAndUpdate(
    { _id: req.params.id, userId: req.user._id },
    { $set: updates },
    { new: true, runValidators: true }
  );
  if (!mentor) throw new ApiError(404, 'Mentor not found');
  res.json(mentor);
});

exports.deleteMentor = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id, 'mentor id');
  const mentor = await Mentor.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
  if (!mentor) throw new ApiError(404, 'Mentor not found');
  res.json({ success: true, message: 'Mentor profile deleted' });
});

exports.getMyMentorProfile = asyncHandler(async (req, res) => {
  const mentor = await Mentor.findOne({ userId: req.user._id });
  if (!mentor) throw new ApiError(404, 'No mentor profile found');
  res.json(mentor);
});
