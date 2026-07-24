const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const mongoose = require('mongoose');
const { corsOptions } = require('../config/cors');
const { parsePositiveInteger } = require('../config/env');
const notFound = require('../middleware/notFound');
const errorHandler = require('../middleware/errorHandler');

const app = express();

app.disable('x-powered-by');
if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);

app.use(helmet());
app.use(cors(corsOptions));
app.options('*', cors(corsOptions));
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan(process.env.NODE_ENV === 'production' ? ':method :status :response-time ms' : 'dev'));
}
app.use(express.json({ limit: process.env.JSON_BODY_LIMIT || '100kb' }));
app.use(express.urlencoded({ extended: true, limit: process.env.URLENCODED_BODY_LIMIT || '100kb' }));

const windowMs = parsePositiveInteger('RATE_LIMIT_WINDOW_MS', 15 * 60 * 1000);
const maxRequests = parsePositiveInteger('RATE_LIMIT_MAX_REQUEST', 500);
const limiterResponse = (message) => (req, res) => res.status(429).json({ success: false, message });
const commonLimiterOptions = {
  windowMs,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
};

app.use('/api/', rateLimit({
  ...commonLimiterOptions,
  max: maxRequests,
  handler: limiterResponse('Too many requests, please try again later'),
}));

app.use(['/api/auth/login', '/api/auth/register', '/api/auth/register-college'], rateLimit({
  ...commonLimiterOptions,
  max: process.env.NODE_ENV === 'production' ? Math.min(maxRequests, 20) : maxRequests,
  handler: limiterResponse('Too many authentication attempts, please try again later'),
}));

app.use([
  '/api/auth/send-otp',
  '/api/auth/verify-otp',
  '/api/auth/forgot-password',
  '/api/auth/reset-password',
], rateLimit({
  ...commonLimiterOptions,
  max: process.env.NODE_ENV === 'production' ? 10 : Math.min(maxRequests, 100),
  handler: limiterResponse('Too many OTP requests, please try again later'),
}));

app.get('/api/health', (req, res) => res.json({
  status: 'ok',
  uptimeSeconds: Math.floor(process.uptime()),
  timestamp: new Date().toISOString(),
}));

app.get('/api/ready', (req, res) => {
  const ready = mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({
    status: ready ? 'ready' : 'not-ready',
    database: ready ? 'connected' : 'disconnected',
  });
});

app.use('/api/auth', require('../routes/auth'));
app.use('/api/users', require('../routes/users'));
app.use('/api/colleges', require('../routes/colleges'));
app.use('/api/mentors', require('../routes/mentors'));
app.use('/api/mentorship', require('../routes/mentorship'));
app.use('/api/chat', require('../routes/chat'));
app.use('/api/ai', require('../routes/ai'));
app.use('/api/discussions', require('../routes/discussions'));
app.use('/api/jobs', require('../routes/jobs'));
app.use('/api/events', require('../routes/events'));
app.use('/api/notifications', require('../routes/notifications'));

app.use(notFound);
app.use(errorHandler);

module.exports = app;
