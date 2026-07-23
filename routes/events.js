const router = require('express').Router();
const auth = require('../middleware/auth');
const { requireApprovedUser, requireRole } = require('../middleware/authorize');
const { listEvents, createEvent, getEvent, registerForEvent } = require('../controllers/eventController');

router.get('/', listEvents);
router.post('/', auth, createEvent);
router.get('/:id', getEvent);
router.post('/:id/register', auth, requireRole('student'), requireApprovedUser, registerForEvent);

module.exports = router;
