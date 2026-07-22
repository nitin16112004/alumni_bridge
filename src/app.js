const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const { createCorsOptions } = require('../config/cors');

const app = express();

app.use(helmet());
app.use(cors(createCorsOptions()));
app.use(morgan('dev'));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const windowMs = parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000;
const maxRequests = parseInt(process.env.RATE_LIMIT_MAX_REQUEST) || 500;

const limiter = rateLimit({ windowMs, max: maxRequests });
app.use('/api/', limiter);

const authLimiter = rateLimit({
  windowMs,
  max: process.env.NODE_ENV === 'production' ? Math.min(maxRequests, 20) : maxRequests,
});
app.use('/api/auth/', authLimiter);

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

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

app.use((err, req, res, next) => {
  if (err.code === 'CORS_ORIGIN_BLOCKED') {
    console.warn(err.message);
    return res.status(403).json({ success: false, message: 'Origin not allowed by CORS policy' });
  }

  const diagnostic = process.env.NODE_ENV === 'production'
    ? { name: err.name, code: err.code, method: req.method, path: req.path }
    : err.stack || err;
  console.error('Unhandled request error', diagnostic);
  return res.status(500).json({ success: false, message: 'Internal server error' });
});

module.exports = app;
