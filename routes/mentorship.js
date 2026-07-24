const router = require('express').Router();
const auth = require('../middleware/auth');
const { requireApprovedUser, requireRole } = require('../middleware/authorize');
const { sendRequest, getSentRequests, getReceivedRequests, respondToRequest } = require('../controllers/mentorshipController');

router.post('/request', auth, requireRole('student'), requireApprovedUser, sendRequest);
router.get('/sent', auth, requireRole('student'), getSentRequests);
router.get('/received', auth, requireRole('alumni'), getReceivedRequests);
router.put('/respond/:requestId', auth, requireRole('alumni'), requireApprovedUser, respondToRequest);

module.exports = router;
