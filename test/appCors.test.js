const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'production';
process.env.CLIENT_URL = 'https://alumni-bridge-frontend.vercel.app/';
process.env.CLIENT_URLS = 'http://localhost:5173/';

const app = require('../src/app');

let server;
let baseUrl;

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

test('health requests without an Origin header remain available', async () => {
  const response = await fetch(`${baseUrl}/api/health`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok' });
});

test('allows the normalized production frontend origin', async () => {
  const response = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: 'https://alumni-bridge-frontend.vercel.app' },
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('access-control-allow-origin'), 'https://alumni-bridge-frontend.vercel.app');
});

test('allows explicitly configured localhost in production', async () => {
  const response = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: 'http://localhost:5173' },
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('access-control-allow-origin'), 'http://localhost:5173');
});

test('rejects an unknown origin with HTTP 403', async () => {
  const response = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: 'https://malicious.example' },
  });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), {
    success: false,
    message: 'Origin not allowed by CORS policy',
  });
});
