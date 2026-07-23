const jwt = require('jsonwebtoken');
const User = require('../models/User');
const College = require('../models/College');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

const authenticate = asyncHandler(async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) throw new ApiError(401, 'No token provided');

  const token = authHeader.slice(7).trim();
  if (!token) throw new ApiError(401, 'No token provided');
  const decoded = jwt.verify(token, process.env.JWT_SECRET);
  if (!decoded.id) throw new ApiError(401, 'Invalid or expired token');

  if (decoded.entityType === 'college') {
    const college = await College.findById(decoded.id);
    if (!college) throw new ApiError(401, 'College account no longer exists');
    req.college = college;
    req.entityType = 'college';
  } else {
    const user = await User.findById(decoded.id);
    if (!user) throw new ApiError(401, 'User account no longer exists');
    req.user = user;
    req.entityType = 'user';
  }

  next();
});

module.exports = authenticate;
