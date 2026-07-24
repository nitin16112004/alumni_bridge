const Notification = require('../models/Notification');

const createNotification = async (payload, io) => {
  const notification = await Notification.create(payload);
  if (io) io.to(`user_${payload.userId}`).emit('notification', notification);
  return notification;
};

const createNotificationSafely = async (payload, io) => {
  try {
    return await createNotification(payload, io);
  } catch (error) {
    console.error('Notification creation failed', {
      type: payload.type,
      name: error.name,
      code: error.code,
    });
    return null;
  }
};

const fanOutNotifications = async ({ users, type, message, link, io }) => {
  if (!users.length) return { inserted: 0 };

  const documents = users.map((user) => ({
    userId: user._id || user,
    type,
    message,
    link,
  }));

  try {
    const inserted = await Notification.insertMany(documents, { ordered: false });
    if (io) {
      inserted.forEach((notification) => {
        io.to(`user_${notification.userId}`).emit('notification', notification);
      });
    }
    return { inserted: inserted.length };
  } catch (error) {
    console.error('Notification fan-out failed', {
      type,
      recipients: users.length,
      name: error.name,
      code: error.code,
    });
    return { inserted: 0, error: true };
  }
};

module.exports = { createNotification, createNotificationSafely, fanOutNotifications };
