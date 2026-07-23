const jwt = require('jsonwebtoken');
const Message = require('../models/Message');
const User = require('../models/User');
const { createNotification } = require('../services/notificationService');
const { getAuthorizedConversation } = require('../controllers/chatController');
const { requireString } = require('../utils/validation');

const activeSockets = new Map();

const safeMessage = (error) => {
  if ([400, 403, 404, 409].includes(error?.statusCode)) return error.message;
  return 'Unable to complete socket operation';
};

const fail = (socket, ack, operation, error) => {
  const payload = { success: false, operation, message: safeMessage(error) };
  if (typeof ack === 'function') ack(payload);
  else socket.emit('operation-error', payload);
};

const succeed = (ack, data = {}) => {
  if (typeof ack === 'function') ack({ success: true, ...data });
};

const parseConversationArgs = (payload, ack) => ({
  conversationId: typeof payload === 'string' ? payload : payload?.conversationId,
  ack: typeof ack === 'function' ? ack : undefined,
});

const initSocket = (io) => {
  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('Authentication required'));

    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      if ((decoded.entityType || 'user') !== 'user' || !decoded.id) {
        return next(new Error('User authentication required'));
      }
      const user = await User.findById(decoded.id)
        .select('name role collegeId isApproved approvalStatus');
      if (!user || !user.isApproved || user.approvalStatus === 'rejected') {
        return next(new Error('Approved user authentication required'));
      }
      socket.userId = String(user._id);
      socket.user = user;
      return next();
    } catch {
      return next(new Error('Invalid or expired token'));
    }
  });

  io.on('connection', (socket) => {
    const userSockets = activeSockets.get(socket.userId) || new Set();
    const wasOffline = userSockets.size === 0;
    userSockets.add(socket.id);
    activeSockets.set(socket.userId, userSockets);

    socket.join(`user_${socket.userId}`);
    if (wasOffline) io.emit('user-status', { userId: socket.userId, online: true });

    socket.on('join-conversation', async (payload, ack) => {
      const args = parseConversationArgs(payload, ack);
      try {
        const conversation = await getAuthorizedConversation(args.conversationId, socket.userId);
        await socket.join(`conv_${conversation._id}`);
        succeed(args.ack);
      } catch (error) {
        fail(socket, args.ack, 'join-conversation', error);
      }
    });

    socket.on('leave-conversation', async (payload, ack) => {
      const args = parseConversationArgs(payload, ack);
      try {
        const conversation = await getAuthorizedConversation(args.conversationId, socket.userId);
        await socket.leave(`conv_${conversation._id}`);
        succeed(args.ack);
      } catch (error) {
        fail(socket, args.ack, 'leave-conversation', error);
      }
    });

    socket.on('send-message', async (payload = {}, ack) => {
      try {
        const content = requireString(payload.content, 'Message', { max: 2000 });
        const conversation = await getAuthorizedConversation(payload.conversationId, socket.userId);
        const message = await Message.create({
          conversationId: conversation._id,
          senderId: socket.userId,
          content,
          readBy: [socket.userId],
        });
        await message.populate('senderId', 'name profilePhoto');

        conversation.lastMessage = content;
        conversation.lastMessageAt = new Date();
        await conversation.save();
        io.to(`conv_${conversation._id}`).emit('receive-message', message);

        const recipientId = conversation.participants.find(
          participant => String(participant) !== socket.userId
        );
        if (recipientId) {
          try {
            await createNotification({
              userId: recipientId,
              type: 'message',
              message: `New message from ${socket.user.name}`,
              link: '/chat',
            }, io);
          } catch (error) {
            console.error('Socket notification failed', { name: error.name, code: error.code });
          }
        }
        succeed(ack, { message });
      } catch (error) {
        fail(socket, ack, 'send-message', error);
      }
    });

    socket.on('typing', async (payload = {}, ack) => {
      try {
        const conversation = await getAuthorizedConversation(payload.conversationId, socket.userId);
        socket.to(`conv_${conversation._id}`).emit('typing', { userId: socket.userId });
        succeed(ack);
      } catch (error) {
        fail(socket, ack, 'typing', error);
      }
    });

    socket.on('stop-typing', async (payload = {}, ack) => {
      try {
        const conversation = await getAuthorizedConversation(payload.conversationId, socket.userId);
        socket.to(`conv_${conversation._id}`).emit('stop-typing', { userId: socket.userId });
        succeed(ack);
      } catch (error) {
        fail(socket, ack, 'stop-typing', error);
      }
    });

    socket.on('mark-read', async (payload = {}, ack) => {
      try {
        const conversation = await getAuthorizedConversation(payload.conversationId, socket.userId);
        const result = await Message.updateMany(
          {
            conversationId: conversation._id,
            senderId: { $ne: socket.userId },
            readBy: { $nin: [socket.userId] },
          },
          { $addToSet: { readBy: socket.userId } }
        );
        succeed(ack, { modifiedCount: result.modifiedCount });
      } catch (error) {
        fail(socket, ack, 'mark-read', error);
      }
    });

    socket.on('disconnect', () => {
      const sockets = activeSockets.get(socket.userId);
      sockets?.delete(socket.id);
      if (!sockets?.size) {
        activeSockets.delete(socket.userId);
        io.emit('user-status', { userId: socket.userId, online: false });
      }
    });
  });
};

module.exports = initSocket;
module.exports.activeSockets = activeSockets;
