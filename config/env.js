const REQUIRED_ENV = ['MONGO_URI', 'JWT_SECRET'];
const VALID_NODE_ENVS = new Set(['development', 'test', 'production']);

const parsePositiveInteger = (name, fallback, { min = 1, max = Number.MAX_SAFE_INTEGER } = {}) => {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;

  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}`);
  }
  return value;
};

const validateEnv = () => {
  const missing = REQUIRED_ENV.filter((name) => !process.env[name]?.trim());
  if (missing.length) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }

  const nodeEnv = process.env.NODE_ENV || 'development';
  if (!VALID_NODE_ENVS.has(nodeEnv)) {
    throw new Error('NODE_ENV must be development, test, or production');
  }

  parsePositiveInteger('PORT', 5000, { max: 65535 });
  parsePositiveInteger('BCRYPT_SALT_ROUNDS', 12, { min: 8, max: 15 });
  parsePositiveInteger('OTP_EXPIRES_MIN', 10, { max: 60 });
  parsePositiveInteger('RATE_LIMIT_WINDOW_MS', 15 * 60 * 1000);
  parsePositiveInteger('RATE_LIMIT_MAX_REQUEST', 500);

  if (
    nodeEnv === 'production'
    && !process.env.CLIENT_URL?.trim()
    && !process.env.CLIENT_URLS?.trim()
  ) {
    throw new Error('CLIENT_URL or CLIENT_URLS is required in production');
  }

  return {
    nodeEnv,
    port: parsePositiveInteger('PORT', 5000, { max: 65535 }),
  };
};

module.exports = { parsePositiveInteger, validateEnv };
