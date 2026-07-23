const router = require('express').Router();
const auth = require('../middleware/auth');
const { requireUser } = require('../middleware/authorize');
const { getProfile, updateProfile, changePassword } = require('../controllers/userController');

router.get('/profile/:id', getProfile);
router.put('/profile', auth, requireUser, updateProfile);
router.put('/password', auth, requireUser, changePassword);

module.exports = router;
