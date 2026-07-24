const router = require('express').Router();
const auth = require('../middleware/auth');
const { requireApprovedUser, requireRole } = require('../middleware/authorize');
const { listJobs, createJob, getJob, updateJob, deleteJob } = require('../controllers/jobController');

router.get('/', listJobs);
router.post('/', auth, requireRole('alumni'), requireApprovedUser, createJob);
router.get('/:id', getJob);
router.put('/:id', auth, requireRole('alumni'), requireApprovedUser, updateJob);
router.delete('/:id', auth, requireRole('alumni'), requireApprovedUser, deleteJob);

module.exports = router;
