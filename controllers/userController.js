const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const {
  assertObjectId,
  optionalString,
  optionalUrl,
  requireString,
  stringArray,
} = require('../utils/validation');

const PUBLIC_PROFILE_FIELDS = [
  'name',
  'role',
  'collegeId',
  'graduationYear',
  'currentCompany',
  'currentRole',
  'skills',
  'bio',
  'profilePhoto',
].join(' ');

exports.getProfile = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id, 'user id');
  const user = await User.findById(req.params.id)
    .select(PUBLIC_PROFILE_FIELDS)
    .populate('collegeId', 'name domain');
  if (!user) throw new ApiError(404, 'User not found');
  res.json(user);
});

exports.updateProfile = asyncHandler(async (req, res) => {
  const updates = {};
  if (req.body.name !== undefined) {
    updates.name = requireString(req.body.name, 'Name', { min: 2, max: 100 });
  }
  if (req.body.bio !== undefined) updates.bio = optionalString(req.body.bio, 'Bio', { max: 2000 });
  if (req.body.skills !== undefined) {
    updates.skills = stringArray(req.body.skills, 'Skills', { maxItems: 30, maxLength: 80 });
  }
  if (req.body.profilePhoto !== undefined) {
    updates.profilePhoto = optionalUrl(req.body.profilePhoto, 'Profile photo');
  }
  if (req.body.graduationYear !== undefined) {
    const year = Number(req.body.graduationYear);
    if (!Number.isInteger(year) || year < 1950 || year > 2100) {
      throw new ApiError(400, 'Graduation year must be between 1950 and 2100');
    }
    updates.graduationYear = year;
  }
  if (req.user.role === 'alumni') {
    if (req.body.currentCompany !== undefined) {
      updates.currentCompany = optionalString(req.body.currentCompany, 'Current company', { max: 150 });
    }
    if (req.body.currentRole !== undefined) {
      updates.currentRole = optionalString(req.body.currentRole, 'Current role', { max: 150 });
    }
  }

  const user = await User.findByIdAndUpdate(
    req.user._id,
    { $set: updates },
    { new: true, runValidators: true }
  );
  if (!user) throw new ApiError(404, 'User not found');
  res.json(user);
});

exports.changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (typeof currentPassword !== 'string' || !currentPassword) {
    throw new ApiError(400, 'Current password is required');
  }
  if (typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 72) {
    throw new ApiError(400, 'New password must be between 8 and 72 characters');
  }

  const user = await User.findById(req.user._id).select('+password');
  if (!user) throw new ApiError(404, 'User not found');
  if (!(await user.comparePassword(currentPassword))) {
    throw new ApiError(400, 'Current password is incorrect');
  }
  if (await user.comparePassword(newPassword)) {
    throw new ApiError(400, 'New password must differ from the current password');
  }

  user.password = newPassword;
  await user.save();
  res.json({ success: true, message: 'Password updated' });
});
