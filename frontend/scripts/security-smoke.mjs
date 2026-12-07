import assert from 'node:assert/strict';

const base = process.env.SIDEC_TEST_URL ?? 'http://127.0.0.1:3000';
const origin = new URL(base).origin;

async function check(path, expected, options = {}) {
  const response = await fetch(new URL(path, base), { redirect: 'manual', ...options });
  assert.equal(response.status, expected, `${path}: expected ${expected}, got ${response.status}`);
  return response;
}

await check('/api', 404);
await check('/api/docs', 404);
await check('/api/openapi.json', 404);
await check('/api/agencias', 404);
await check('/_luxel/view/dashboard', 401);

const page = await check('/dom/login-es', 200);
const setCookie = page.headers.get('set-cookie') ?? '';
assert.match(setCookie, /__Host-luxel_session=[A-Za-z0-9_-]{43}/);
assert.match(setCookie, /HttpOnly/i);
assert.match(setCookie, /Secure/i);
assert.match(setCookie, /SameSite=Strict/i);
const cookie = setCookie.split(';', 1)[0];
const sameOrigin = { Cookie: cookie, Origin: origin, 'Sec-Fetch-Site': 'same-origin',
  'Content-Type': 'application/json' };

await check('/_luxel/view/dashboard', 401, { headers: sameOrigin });
const login = await check('/_luxel/view/login-es', 200, { headers: sameOrigin });
assert.ok(login.headers.get('x-luxel-csrf'));
assert.equal(login.headers.get('cache-control'), 'no-store');

await check('/_luxel/event', 403, { method: 'POST',
  headers: { ...sameOrigin, Origin: 'https://attacker.example', 'Sec-Fetch-Site': 'cross-site' },
  body: '{}' });
await check('/_luxel/event', 403, { method: 'POST', headers: sameOrigin, body: '{}' });
await check('/_luxel/event', 403, { method: 'POST',
  headers: { ...sameOrigin, 'X-CSRF-Token': 'incorrect' }, body: '{}' });
await check('/_luxel/event', 413, { method: 'POST', headers: sameOrigin,
  body: JSON.stringify({ content: 'x'.repeat(20_000) }) });

process.stdout.write('Luxel gateway security smoke: passed\n');
