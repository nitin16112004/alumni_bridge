const jwt = require('jsonwebtoken');
const College = require('../models/College');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const {
  assertObjectId,
  optionalString,
  requireEmail,
  requireString,
} = require('../utils/validation');

const signToken = (id, entityType = 'user') => jwt.sign(
  { id: String(id), entityType },
  process.env.JWT_SECRET,
  { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
);

const userPayload = (user) => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  role: user.role,
  isApproved: user.isApproved,
  approvalStatus: user.approvalStatus,
  collegeId: user.collegeId,
});

const collegePayload = (college) => ({
  _id: college._id,
  name: college.name,
  email: college.email,
  domain: college.domain,
  entityType: 'college',
  isApproved: true,
});

const assertPassword = (value, field = 'Password') => {
  if (typeof value !== 'string' || value.length < 8 || value.length > 72) {
    throw new ApiError(400, `${field} must be between 8 and 72 characters`);
  }
  return value;
};

const assertEmailAvailable = async (email) => {
  const [user, college] = await Promise.all([
    User.exists({ email }),
    College.exists({ email }),
  ]);
  if (user || college) throw new ApiError(409, 'Email already registered');
};

exports.registerUser = asyncHandler(async (req, res) => {
  const name = requireString(req.body.name, 'Name', { min: 2, max: 100 });
  const email = requireEmail(req.body.email);
  const password = assertPassword(req.body.password);
  const { role } = req.body;
  if (!['student', 'alumni'].includes(role)) {
    throw new ApiError(400, 'Role must be student or alumni');
  }

  let collegeId = null;
  if (req.body.collegeId) {
    assertObjectId(req.body.collegeId, 'collegeId');
    const collegeExists = await College.exists({ _id: req.body.collegeId });
    if (!collegeExists) throw new ApiError(400, 'Invalid collegeId');
    collegeId = req.body.collegeId;
  }

  let graduationYear;
  if (role === 'alumni' && req.body.graduationYear !== undefined) {
    graduationYear = Number(req.body.graduationYear);
    if (!Number.isInteger(graduationYear) || graduationYear < 1950 || graduationYear > 2100) {
      throw new ApiError(400, 'Graduation year must be between 1950 and 2100');
    }
  }

  await assertEmailAvailable(email);

  let user;
  try {
    user = await User.create({
      name,
      email,
      password,
      role,
      collegeId,
      graduationYear,
      isApproved: false,
      approvalStatus: 'pending',
    });
  } catch (error) {
    if (error.code === 11000) throw new ApiError(409, 'Email already registered');
    throw error;
  }

  if (collegeId) {
    await College.findByIdAndUpdate(collegeId, { $addToSet: { pendingUsers: user._id } });
  }

  const token = signToken(user._id, 'user');
  res.status(201).json({
    success: true,
    token,
    user: userPayload(user),
    entityType: 'user',
  });
});

exports.registerCollege = asyncHandler(async (req, res) => {
  const name = requireString(req.body.name, 'Name', { min: 2, max: 150 });
  const email = requireEmail(req.body.email);
  const password = assertPassword(req.body.password);
  const domain = optionalString(req.body.domain, 'Domain', { max: 255 });

  await assertEmailAvailable(email);

  let college;
  try {
    college = await College.create({ name, email, password, domain: domain?.toLowerCase() });
  } catch (error) {
    if (error.code === 11000) throw new ApiError(409, 'Email already registered');
    throw error;
  }

  const token = signToken(college._id, 'college');
  res.status(201).json({
    success: true,
    token,
    college: collegePayload(college),
    entityType: 'college',
  });
});

exports.login = asyncHandler(async (req, res) => {
  const email = requireEmail(req.body.email);
  if (typeof req.body.password !== 'string' || !req.body.password) {
    throw new ApiError(400, 'Password is required');
  }

  const user = await User.findOne({ email }).select('+password');
  if (user) {
    if (!(await user.comparePassword(req.body.password))) {
      throw new ApiError(401, 'Invalid credentials');
    }
    return res.json({
      success: true,
      token: signToken(user._id, 'user'),
      user: userPayload(user),
      entityType: 'user',
    });
  }

  const college = await College.findOne({ email }).select('+password');
  if (!college || !(await college.comparePassword(req.body.password))) {
    throw new ApiError(401, 'Invalid credentials');
  }

  return res.json({
    success: true,
    token: signToken(college._id, 'college'),
    college: collegePayload(college),
    entityType: 'college',
  });
});

exports.getMe = asyncHandler(async (req, res) => {
  if (req.entityType === 'college') {
    return res.json({
      success: true,
      college: collegePayload(req.college),
      entityType: 'college',
    });
  }
  return res.json({
    success: true,
    user: userPayload(req.user),
    entityType: 'user',
  });
});

exports.signToken = signToken;
