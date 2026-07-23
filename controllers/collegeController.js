const College = require('../models/College');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { createNotificationSafely } = require('../services/notificationService');
const { assertObjectId } = require('../utils/validation');

exports.getCollegeInfo = asyncHandler(async (req, res) => {
  const college = await College.findById(req.college._id).select('-password');
  if (!college) throw new ApiError(404, 'College not found');
  res.json(college);
});

exports.listColleges = asyncHandler(async (req, res) => {
  const colleges = await College.find({}).select('name domain logo').sort({ name: 1 }).limit(500);
  res.json(colleges);
});

exports.getPendingUsers = asyncHandler(async (req, res) => {
  const users = await User.find({
    collegeId: req.college._id,
    isApproved: false,
    $or: [
      { approvalStatus: 'pending' },
      { approvalStatus: { $exists: false } },
    ],
  })
    .select('name email role graduationYear createdAt approvalStatus isApproved')
    .sort({ createdAt: 1 })
    .limit(500);
  res.json(users);
});

const getScopedUser = async (college, userId) => {
  assertObjectId(userId, 'userId');
  const user = await User.findById(userId);
  if (!user) throw new ApiError(404, 'User not found');
  if (!user.collegeId || String(user.collegeId) !== String(college._id)) {
    throw new ApiError(403, 'User does not belong to your college');
  }
  return user;
};

exports.approveUser = asyncHandler(async (req, res) => {
  const user = await getScopedUser(req.college, req.params.userId);
  const isPending = !user.isApproved && (!user.approvalStatus || user.approvalStatus === 'pending');
  if (!isPending) throw new ApiError(409, `User is already ${user.approvalStatus || 'processed'}`);

  const updatedUser = await User.findOneAndUpdate(
    {
      _id: user._id,
      collegeId: req.college._id,
      isApproved: false,
      $or: [
        { approvalStatus: 'pending' },
        { approvalStatus: { $exists: false } },
      ],
    },
    { $set: { isApproved: true, approvalStatus: 'approved' } },
    { new: true, runValidators: true }
  );
  if (!updatedUser) throw new ApiError(409, 'User approval status changed; refresh and try again');

  const arrayField = updatedUser.role === 'alumni' ? 'approvedAlumni' : 'approvedStudents';
  const otherArrayField = updatedUser.role === 'alumni' ? 'approvedStudents' : 'approvedAlumni';
  try {
    await College.updateOne(
      { _id: req.college._id },
      {
        $pull: { pendingUsers: updatedUser._id, [otherArrayField]: updatedUser._id },
        $addToSet: { [arrayField]: updatedUser._id },
      }
    );
  } catch (error) {
    await User.updateOne(
      { _id: updatedUser._id, approvalStatus: 'approved' },
      { $set: { isApproved: false, approvalStatus: 'pending' } }
    );
    throw error;
  }

  const link = updatedUser.role === 'alumni' ? '/alumni/dashboard' : '/dashboard';
  await createNotificationSafely({
    userId: updatedUser._id,
    type: 'approval',
    message: `Your registration has been approved by ${req.college.name}!`,
    link,
  }, req.app.get('io'));
  res.json({ success: true, message: 'User approved', user: updatedUser });
});

exports.rejectUser = asyncHandler(async (req, res) => {
  const user = await getScopedUser(req.college, req.params.userId);
  const isPending = !user.isApproved && (!user.approvalStatus || user.approvalStatus === 'pending');
  if (!isPending) throw new ApiError(409, `User is already ${user.approvalStatus || 'processed'}`);

  const updatedUser = await User.findOneAndUpdate(
    {
      _id: user._id,
      collegeId: req.college._id,
      isApproved: false,
      $or: [
        { approvalStatus: 'pending' },
        { approvalStatus: { $exists: false } },
      ],
    },
    { $set: { isApproved: false, approvalStatus: 'rejected' } },
    { new: true, runValidators: true }
  );
  if (!updatedUser) throw new ApiError(409, 'User approval status changed; refresh and try again');

  try {
    await College.updateOne(
      { _id: req.college._id },
      {
        $pull: {
          pendingUsers: updatedUser._id,
          approvedAlumni: updatedUser._id,
          approvedStudents: updatedUser._id,
        },
      },
    );
  } catch (error) {
    await User.updateOne(
      { _id: updatedUser._id, approvalStatus: 'rejected' },
      { $set: { isApproved: false, approvalStatus: 'pending' } }
    );
    throw error;
  }

  await createNotificationSafely({
    userId: updatedUser._id,
    type: 'approval',
    message: `Your registration was not approved by ${req.college.name}.`,
    link: '/profile',
  }, req.app.get('io'));
  res.json({ success: true, message: 'User rejected', user: updatedUser });
});
