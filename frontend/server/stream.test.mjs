import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import test from 'node:test';

import { hashSessionId, newSessionId } from '@luxel-framework/gateway';
import { startHost } from '@luxel-framework/gateway';

test('all streamed data views end in a generic error state after a failure', async () => {
  process.env.LUXEL_ENV = 'production';
  // Required in production since Luxel Sprint 12: the host answers only these names (421 otherwise).
  process.env.LUXEL_HOSTS = '127.0.0.1';
  process.env.LUXEL_VIEW_KEYS = `test:${Buffer.alloc(32, 7).toString('base64')}`;
  process.env.LUXEL_SESSION_DELEGATE_SECRET = 'test-secret-with-at-least-thirty-two-characters';
  process.env.LUXEL_SESSION_DELEGATE_URL = 'http://sidec-test.invalid/aegis/v1/sessions';
  process.env.SIDEC_LUXEL_BACKEND_URL = 'http://sidec-test.invalid';
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const signingKey = `test:${privateKey.export({ format: 'jwk' }).d}`;
  process.env.LUXEL_PROVENANCE_KEYS = `test:${publicKey.export({ format: 'jwk' }).x}`;
  execFileSync('./node_modules/.bin/luxel', ['sign'], {
    env: { ...process.env, LUXEL_SIGNING_KEY: signingKey },
  });
  const sessionId = newSessionId();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    if (String(url).endsWith('/sessions/validate')) {
      assert.equal(JSON.parse(options.body).key, hashSessionId(sessionId));
      return Response.json({ principal: { userId: '1', roles: ['admin'], displayName: 'Test' },
        createdAt: Date.now() - 1000, expiresAt: Date.now() + 60_000, accessToken: 'server-only-token' });
    }
    throw new Error('Simulated backend failure');
  };
  let host;
  try {
    host = await startHost('luxel.config.json', 0);
    const healthy = await originalFetch(`http://127.0.0.1:${host.port}/healthz`);
    assert.equal(healthy.status, 200);
    for (const view of ['agencies', 'agency-detail', 'collection-detail']) {
      const response = await originalFetch(`http://127.0.0.1:${host.port}/dom/${view}`, {
        headers: { Cookie: `__Host-luxel_session=${sessionId}` },
      });
      assert.equal(response.status, 200, view);
      const html = await response.text();
      assert.match(html, /<p role="alert"/, view);
      assert.doesNotMatch(html, /Simulated backend failure|server-only-token/, view);
    }
  } finally {
    if (host) await host.close();
    globalThis.fetch = originalFetch;
  }
});
