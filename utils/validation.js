const mongoose = require('mongoose');
const ApiError = require('./ApiError');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const normalizeEmail = (value = '') => String(value).trim().toLowerCase();

const requireEmail = (value) => {
  const email = normalizeEmail(value);
  if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
    throw new ApiError(400, 'A valid email is required');
  }
  return email;
};

const requireString = (value, field, { min = 1, max = 1000 } = {}) => {
  if (typeof value !== 'string') throw new ApiError(400, `${field} is required`);
  const normalized = value.trim();
  if (normalized.length < min || normalized.length > max) {
    throw new ApiError(400, `${field} must be between ${min} and ${max} characters`);
  }
  return normalized;
};

const optionalString = (value, field, { max = 1000, allowEmpty = true } = {}) => {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') throw new ApiError(400, `${field} must be a string`);
  const normalized = value.trim();
  if (!allowEmpty && !normalized) throw new ApiError(400, `${field} cannot be empty`);
  if (normalized.length > max) throw new ApiError(400, `${field} must not exceed ${max} characters`);
  return normalized;
};

const stringArray = (value, field, { maxItems = 20, maxLength = 80 } = {}) => {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > maxItems) {
    throw new ApiError(400, `${field} must be an array with at most ${maxItems} items`);
  }
  const normalized = value.map((item) => requireString(item, field, { max: maxLength }));
  return [...new Set(normalized)];
};

const assertObjectId = (value, field = 'id') => {
  if (!mongoose.isObjectIdOrHexString(value)) throw new ApiError(400, `Invalid ${field}`);
  return value;
};

const parsePagination = (query, { defaultLimit = 20, maxLimit = 100 } = {}) => {
  const page = Number(query.page ?? 1);
  const requestedLimit = Number(query.limit ?? defaultLimit);
  if (!Number.isInteger(page) || page < 1) throw new ApiError(400, 'page must be a positive integer');
  if (!Number.isInteger(requestedLimit) || requestedLimit < 1) {
    throw new ApiError(400, 'limit must be a positive integer');
  }
  const limit = Math.min(requestedLimit, maxLimit);
  return { page, limit, skip: (page - 1) * limit };
};

const escapeRegex = (value = '') => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const optionalUrl = (value, field, { allowEmpty = true } = {}) => {
  const normalized = optionalString(value, field, { max: 2048, allowEmpty });
  if (!normalized) return normalized;
  try {
    const url = new URL(normalized);
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('unsupported protocol');
  } catch {
    throw new ApiError(400, `${field} must be a valid HTTP or HTTPS URL`);
  }
  return normalized;
};

module.exports = {
  assertObjectId,
  escapeRegex,
  normalizeEmail,
  optionalString,
  optionalUrl,
  parsePagination,
  requireEmail,
  requireString,
  stringArray,
};
