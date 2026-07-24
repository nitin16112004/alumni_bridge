const router = require('express').Router();
const auth = require('../middleware/auth');
const { requireUser } = require('../middleware/authorize');
const { getNotifications, markRead, markAllRead } = require('../controllers/notificationController');

router.use(auth, requireUser);
router.get('/', getNotifications);
router.put('/read-all', markAllRead);
router.put('/:id/read', markRead);

module.exports = router;
