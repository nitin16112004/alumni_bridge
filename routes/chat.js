const router = require('express').Router();
const auth = require('../middleware/auth');
const { requireApprovedUser, requireUser } = require('../middleware/authorize');
const { getConversations, startConversation, getMessages, sendMessage } = require('../controllers/chatController');

router.use(auth, requireUser, requireApprovedUser);
router.get('/conversations', getConversations);
router.post('/conversations', startConversation);
router.get('/conversations/:id/messages', getMessages);
router.post('/conversations/:id/messages', sendMessage);

module.exports = router;
