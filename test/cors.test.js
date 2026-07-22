const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createOriginValidator,
  getAllowedOrigins,
  normalizeOrigin,
} = require('../config/cors');

const validateOrigin = (validator, origin) => new Promise((resolve) => {
  validator(origin, (error, allowed) => resolve({ error, allowed }));
});

test('normalizes configured origins and removes duplicates', () => {
  const origins = getAllowedOrigins({
    NODE_ENV: 'production',
    CLIENT_URL: ' https://alumni-bridge-frontend.vercel.app/ ',
    CLIENT_URLS: 'https://alumni-bridge-frontend.vercel.app,http://localhost:5173/',
  });

  assert.deepEqual(origins, [
    'https://alumni-bridge-frontend.vercel.app',
    'http://localhost:5173',
  ]);
  assert.equal(normalizeOrigin('https://example.com///'), 'https://example.com');
});

test('adds localhost origins automatically outside production', () => {
  assert.deepEqual(getAllowedOrigins({ NODE_ENV: 'development' }), [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
  ]);
});

test('allows configured origins and requests without an Origin header', async () => {
  const validator = createOriginValidator(['https://frontend.example']);
  assert.deepEqual(await validateOrigin(validator, undefined), { error: null, allowed: true });
  assert.deepEqual(await validateOrigin(validator, 'https://frontend.example/'), { error: null, allowed: true });
});

test('rejects unknown origins with a clear CORS error', async () => {
  const validator = createOriginValidator(['https://frontend.example']);
  const result = await validateOrigin(validator, 'https://malicious.example');
  assert.equal(result.allowed, undefined);
  assert.equal(result.error.code, 'CORS_ORIGIN_BLOCKED');
  assert.equal(result.error.status, 403);
});
