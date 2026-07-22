const crypto = require('crypto');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const normalizeEmail = (value = '') => value.trim().toLowerCase();
const normalizeDomain = (value = '') => value.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');

const slugify = (value = '') => value
  .toLowerCase()
  .trim()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '')
  .slice(0, 60);

const createCollegeSlug = ({ name, domain, email }) => {
  const base = slugify(domain || name) || 'college';
  const identity = normalizeEmail(email);
  const suffix = crypto.createHash('sha256').update(identity).digest('hex').slice(0, 10);
  return `${base}-${suffix}`;
};

const validateCollegeRegistration = ({ name, email, password, domain } = {}) => {
  const normalized = {
    name: typeof name === 'string' ? name.trim() : '',
    email: typeof email === 'string' ? normalizeEmail(email) : '',
    password: typeof password === 'string' ? password : '',
    domain: typeof domain === 'string' ? normalizeDomain(domain) : '',
  };

  if (!normalized.name) return { error: 'Institution name is required', value: normalized };
  if (!EMAIL_PATTERN.test(normalized.email)) return { error: 'Enter a valid email address', value: normalized };
  if (normalized.password.length < 6) return { error: 'Password must be at least 6 characters', value: normalized };

  return { error: null, value: normalized };
};

const classifyRegistrationError = (error) => {
  if (error?.code === 11000) {
    const duplicateField = Object.keys(error.keyPattern || error.keyValue || {})[0];
    if (duplicateField === 'email' || error.message?.includes('email_1')) {
      return { status: 409, message: 'Email already registered' };
    }
    if (duplicateField === 'slug' || error.message?.includes('slug_1')) {
      return { status: 409, message: 'A college with these details already exists' };
    }
    return { status: 409, message: 'This college is already registered' };
  }

  if (error?.name === 'ValidationError') {
    const firstValidationError = Object.values(error.errors || {})[0];
    return { status: 400, message: firstValidationError?.message || 'Invalid college registration details' };
  }

  if (error?.name === 'CastError') {
    return { status: 400, message: 'Invalid college registration details' };
  }

  return { status: 500, message: 'College registration is temporarily unavailable' };
};

module.exports = {
  classifyRegistrationError,
  createCollegeSlug,
  normalizeDomain,
  normalizeEmail,
  validateCollegeRegistration,
};
