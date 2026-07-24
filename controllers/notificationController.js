const Notification = require('../models/Notification');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { assertObjectId, parsePagination } = require('../utils/validation');

exports.getNotifications = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 100 });
  const filter = { userId: req.user._id };
  if (req.query.unread === 'true') filter.isRead = false;

  const [notifications, unreadCount, total] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Notification.countDocuments({ userId: req.user._id, isRead: false }),
    Notification.countDocuments(filter),
  ]);

  res.set('X-Unread-Count', String(unreadCount));
  res.set('X-Total-Count', String(total));
  if (req.query.includeMeta === 'true') {
    return res.json({
      notifications,
      unreadCount,
      pagination: { page, limit, total },
    });
  }
  return res.json(notifications);
});

exports.markRead = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id, 'notification id');
  const notification = await Notification.findOneAndUpdate(
    { _id: req.params.id, userId: req.user._id },
    { $set: { isRead: true } },
    { new: true }
  );
  if (!notification) throw new ApiError(404, 'Notification not found');
  res.json({ success: true, message: 'Marked as read', notification });
});

exports.markAllRead = asyncHandler(async (req, res) => {
  const result = await Notification.updateMany(
    { userId: req.user._id, isRead: false },
    { $set: { isRead: true } }
  );
  res.json({
    success: true,
    message: 'All marked as read',
    modifiedCount: result.modifiedCount,
  });
});
