const normalizeOrigin = (value = '') => value.trim().replace(/\/+$/, '');

const getAllowedOrigins = () => {
  const configured = [
    process.env.CLIENT_URL,
    ...(process.env.CLIENT_URLS || '').split(','),
  ];

  if (process.env.NODE_ENV !== 'production') {
    configured.push('http://localhost:5173', 'http://localhost:5174');
  }

  return [...new Set(configured.filter(Boolean).map(normalizeOrigin).filter(Boolean))];
};

const isOriginAllowed = (origin) => {
  if (!origin) return true;
  return getAllowedOrigins().includes(normalizeOrigin(origin));
};

const originCallback = (origin, callback) => {
  if (isOriginAllowed(origin)) return callback(null, true);

  const error = new Error('Origin is not allowed by CORS');
  error.statusCode = 403;
  error.code = 'CORS_ORIGIN_DENIED';
  return callback(error);
};

const corsOptions = {
  origin: originCallback,
  credentials: true,
  methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Authorization', 'Content-Type'],
  maxAge: 600,
};

const socketCorsOptions = {
  origin: originCallback,
  credentials: true,
  methods: ['GET', 'POST'],
};

module.exports = {
  corsOptions,
  getAllowedOrigins,
  isOriginAllowed,
  normalizeOrigin,
  originCallback,
  socketCorsOptions,
};
