const ApiError = require('../utils/ApiError');

const normalizeError = (error) => {
  if (error instanceof ApiError) return error;
  if (error?.type === 'entity.parse.failed') return new ApiError(400, 'Malformed JSON body');
  if (error?.name === 'CastError') return new ApiError(400, `Invalid ${error.path || 'identifier'}`);
  if (error?.name === 'ValidationError') {
    const message = Object.values(error.errors || {})[0]?.message || 'Validation failed';
    return new ApiError(400, message);
  }
  if (error?.code === 11000) return new ApiError(409, 'Resource already exists');
  if (['JsonWebTokenError', 'TokenExpiredError', 'NotBeforeError'].includes(error?.name)) {
    return new ApiError(401, 'Invalid or expired token');
  }
  if (error?.code === 'CORS_ORIGIN_DENIED') return new ApiError(403, error.message);
  if (error?.status === 429 || error?.statusCode === 429) {
    return new ApiError(429, error.message || 'Too many requests');
  }
  if (error?.statusCode >= 400 && error?.statusCode < 600) {
    return new ApiError(error.statusCode, error.message || 'Request failed');
  }
  return new ApiError(500, 'Internal server error');
};

const errorHandler = (error, req, res, next) => {
  if (res.headersSent) return next(error);

  const normalized = normalizeError(error);
  const isProduction = process.env.NODE_ENV === 'production';
  if (normalized.statusCode >= 500) {
    const diagnostic = isProduction
      ? { name: error?.name, code: error?.code }
      : { name: error?.name, code: error?.code, message: error?.message, stack: error?.stack };
    console.error('Request failed', { method: req.method, path: req.path, ...diagnostic });
  }

  const body = { success: false, message: normalized.message };
  if (!isProduction && normalized.details) body.details = normalized.details;
  return res.status(normalized.statusCode).json(body);
};

module.exports = errorHandler;
