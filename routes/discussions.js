const router = require('express').Router();
const auth = require('../middleware/auth');
const { requireApprovedUser, requireUser } = require('../middleware/authorize');
const { listDiscussions, createDiscussion, getDiscussion, addComment, upvoteDiscussion } = require('../controllers/discussionController');

router.get('/', listDiscussions);
router.get('/:id', getDiscussion);
router.post('/', auth, requireUser, requireApprovedUser, createDiscussion);
router.post('/:id/comments', auth, requireUser, requireApprovedUser, addComment);
router.put('/:id/upvote', auth, requireUser, requireApprovedUser, upvoteDiscussion);

module.exports = router;
