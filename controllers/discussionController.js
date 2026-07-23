const Discussion = require('../models/Discussion');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const {
  assertObjectId,
  parsePagination,
  requireString,
  stringArray,
} = require('../utils/validation');

exports.listDiscussions = asyncHandler(async (req, res) => {
  const { collegeId, tag } = req.query;
  const { limit, skip } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 100 });
  const filter = {};
  if (collegeId) {
    assertObjectId(collegeId, 'collegeId');
    filter.collegeId = collegeId;
  }
  if (tag) filter.tags = requireString(String(tag), 'Tag', { max: 40 }).toLowerCase();

  const discussions = await Discussion.find(filter)
    .populate('authorId', 'name profilePhoto role')
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit);
  res.json(discussions);
});

exports.createDiscussion = asyncHandler(async (req, res) => {
  const title = requireString(req.body.title, 'Title', { min: 3, max: 200 });
  const content = requireString(req.body.content, 'Content', { min: 3, max: 10000 });
  const tags = stringArray(req.body.tags || [], 'Tags', { maxItems: 10, maxLength: 40 })
    .map(tag => tag.toLowerCase());
  const discussion = await Discussion.create({
    title,
    content,
    tags,
    authorId: req.user._id,
    collegeId: req.user.collegeId || null,
  });
  await discussion.populate('authorId', 'name profilePhoto role');
  res.status(201).json(discussion);
});

exports.getDiscussion = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id, 'discussion id');
  const discussion = await Discussion.findById(req.params.id)
    .populate('authorId', 'name profilePhoto role')
    .populate('comments.authorId', 'name profilePhoto role');
  if (!discussion) throw new ApiError(404, 'Discussion not found');
  res.json(discussion);
});

exports.addComment = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id, 'discussion id');
  const content = requireString(req.body.content, 'Comment', { max: 2000 });
  const discussion = await Discussion.findByIdAndUpdate(
    req.params.id,
    { $push: { comments: { authorId: req.user._id, content } } },
    { new: true, runValidators: true }
  );
  if (!discussion) throw new ApiError(404, 'Discussion not found');
  await discussion.populate('comments.authorId', 'name profilePhoto role');
  res.status(201).json(discussion.comments[discussion.comments.length - 1]);
});

exports.upvoteDiscussion = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id, 'discussion id');
  const discussion = await Discussion.findById(req.params.id).select('upvotes');
  if (!discussion) throw new ApiError(404, 'Discussion not found');
  const hasUpvoted = discussion.upvotes.some(id => String(id) === String(req.user._id));
  const updated = await Discussion.findByIdAndUpdate(
    discussion._id,
    hasUpvoted
      ? { $pull: { upvotes: req.user._id } }
      : { $addToSet: { upvotes: req.user._id } },
    { new: true }
  ).select('upvotes');
  res.json({ upvotes: updated.upvotes.length });
});
