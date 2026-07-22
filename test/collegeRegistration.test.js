const test = require('node:test');
const assert = require('node:assert/strict');
const {
  classifyRegistrationError,
  createCollegeSlug,
  validateCollegeRegistration,
} = require('../utils/collegeRegistration');

test('normalizes a valid college registration', () => {
  const result = validateCollegeRegistration({
    name: '  Test College  ',
    email: '  ADMIN@TestCollege.EDU ',
    password: 'Test@123',
    domain: 'https://TestCollege.EDU/',
  });

  assert.equal(result.error, null);
  assert.deepEqual(result.value, {
    name: 'Test College',
    email: 'admin@testcollege.edu',
    password: 'Test@123',
    domain: 'testcollege.edu',
  });
});

test('rejects missing names, invalid emails, and short passwords', () => {
  assert.equal(validateCollegeRegistration({ email: 'a@b.com', password: '123456' }).error, 'Institution name is required');
  assert.equal(validateCollegeRegistration({ name: 'College', email: 'invalid', password: '123456' }).error, 'Enter a valid email address');
  assert.equal(validateCollegeRegistration({ name: 'College', email: 'a@b.com', password: '123' }).error, 'Password must be at least 6 characters');
});

test('generates a non-null deterministic slug for the production unique index', () => {
  const first = createCollegeSlug({ name: 'Test College', domain: '', email: 'one@example.com' });
  const repeated = createCollegeSlug({ name: 'Test College', domain: '', email: 'one@example.com' });
  const second = createCollegeSlug({ name: 'Test College', domain: '', email: 'two@example.com' });
  assert.equal(first, repeated);
  assert.notEqual(first, second);
  assert.match(first, /^test-college-[a-f0-9]{10}$/);
});

test('maps database failures to safe API responses', () => {
  assert.deepEqual(classifyRegistrationError({ code: 11000, keyPattern: { email: 1 } }), { status: 409, message: 'Email already registered' });
  assert.deepEqual(classifyRegistrationError({ code: 11000, keyPattern: { slug: 1 } }), { status: 409, message: 'A college with these details already exists' });
  assert.deepEqual(classifyRegistrationError(new Error('database host and credentials')), { status: 500, message: 'College registration is temporarily unavailable' });
});
