const router = require('express').Router();
const auth = require('../middleware/auth');
const { requireApprovedUser, requireUser } = require('../middleware/authorize');
const { chat, clearHistory } = require('../controllers/aiController');

router.use(auth, requireUser, requireApprovedUser);
router.post('/chat', chat);
router.delete('/history', clearHistory);

module.exports = router;
