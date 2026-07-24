const router = require('express').Router();
const auth = require('../middleware/auth');
const { requireApprovedUser, requireRole } = require('../middleware/authorize');
const { listMentors, getMentor, createMentor, updateMentor, deleteMentor, getMyMentorProfile } = require('../controllers/mentorController');

router.get('/', listMentors);
router.get('/me', auth, requireRole('alumni'), getMyMentorProfile);
router.get('/:id', getMentor);
router.post('/', auth, requireRole('alumni'), requireApprovedUser, createMentor);
router.put('/:id', auth, requireRole('alumni'), requireApprovedUser, updateMentor);
router.delete('/:id', auth, requireRole('alumni'), requireApprovedUser, deleteMentor);

module.exports = router;
