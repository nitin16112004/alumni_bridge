const ApiError = require('../utils/ApiError');

const requireUser = (req, res, next) => {
  if (req.entityType !== 'user' || !req.user) return next(new ApiError(403, 'User account required'));
  return next();
};

const requireCollege = (req, res, next) => {
  if (req.entityType !== 'college' || !req.college) return next(new ApiError(403, 'College account required'));
  return next();
};

const requireRole = (...roles) => (req, res, next) => {
  if (req.entityType !== 'user' || !req.user) return next(new ApiError(403, 'User account required'));
  if (!roles.includes(req.user.role)) return next(new ApiError(403, 'Access denied'));
  return next();
};

const requireApprovedUser = (req, res, next) => {
  if (req.entityType !== 'user' || !req.user) return next(new ApiError(403, 'User account required'));
  if (!req.user.isApproved || req.user.approvalStatus === 'rejected') {
    return next(new ApiError(403, 'Approved user account required'));
  }
  return next();
};

const authorize = (...roles) => (req, res, next) => {
  if (roles.includes('college') && req.entityType === 'college') return next();
  return requireRole(...roles.filter((role) => role !== 'college'))(req, res, next);
};

module.exports = authorize;
module.exports.requireApprovedUser = requireApprovedUser;
module.exports.requireCollege = requireCollege;
module.exports.requireRole = requireRole;
module.exports.requireUser = requireUser;
