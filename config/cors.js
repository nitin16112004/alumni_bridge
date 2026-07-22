const normalizeOrigin = (value = '') => value.trim().replace(/\/+$/, '');

const getAllowedOrigins = (env = process.env) => {
  const configuredOrigins = [
    env.CLIENT_URL,
    ...(env.CLIENT_URLS || '').split(','),
    env.NODE_ENV !== 'production' ? 'http://localhost:5173' : null,
    env.NODE_ENV !== 'production' ? 'http://127.0.0.1:5173' : null,
  ]
    .filter(Boolean)
    .map(normalizeOrigin)
    .filter(Boolean);

  return [...new Set(configuredOrigins)];
};

const createOriginValidator = (allowedOrigins) => (origin, callback) => {
  if (!origin) return callback(null, true);

  const normalizedOrigin = normalizeOrigin(origin);
  if (allowedOrigins.includes(normalizedOrigin)) {
    return callback(null, true);
  }

  const error = new Error(`CORS blocked origin: ${normalizedOrigin}`);
  error.code = 'CORS_ORIGIN_BLOCKED';
  error.status = 403;
  return callback(error);
};

const createCorsOptions = (env = process.env) => ({
  origin: createOriginValidator(getAllowedOrigins(env)),
  credentials: true,
});

module.exports = {
  createCorsOptions,
  createOriginValidator,
  getAllowedOrigins,
  normalizeOrigin,
};
