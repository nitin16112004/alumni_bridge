const router = require('express').Router();
const auth = require('../middleware/auth');
const { requireCollege } = require('../middleware/authorize');
const { getCollegeInfo, listColleges, getPendingUsers, approveUser, rejectUser } = require('../controllers/collegeController');

router.get('/', listColleges);
router.get('/me', auth, requireCollege, getCollegeInfo);
router.get('/pending', auth, requireCollege, getPendingUsers);
router.put('/approve/:userId', auth, requireCollege, approveUser);
router.put('/reject/:userId', auth, requireCollege, rejectUser);

module.exports = router;
