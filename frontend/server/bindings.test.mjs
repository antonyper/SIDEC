import assert from 'node:assert/strict';
import test from 'node:test';

process.env.SIDEC_LUXEL_BACKEND_URL = 'http://sidec-test.invalid';
process.env.LUXEL_SESSION_DELEGATE_SECRET = 'test-secret-with-at-least-thirty-two-characters';
const { createSession, views } = await import('./bindings.mjs');
const guide = views.find((view) => view.viewId === 'guide-form');

test('login uses the backend-owned Aegis service header', async () => {
  const session = createSession();
  const login = views.find((view) => view.viewId === 'login');
  const originalFetch = globalThis.fetch;
  let loginCalls = 0;
  globalThis.fetch = async (url, options) => {
    if (String(url) === 'http://sidec-test.invalid/aegis/v1/session/login') {
      loginCalls += 1;
      assert.equal(options.headers['X-Aegis-Service'], process.env.LUXEL_SESSION_DELEGATE_SECRET);
      assert.equal(options.headers['X-Luxel-Service'], undefined);
      return Response.json({ userId: 1, role: 'ADMIN', name: 'Tester', accessToken: 'server-token' });
    }
    if (String(url) === 'http://sidec-test.invalid/aegis/v1/sessions/open')
      return Response.json({});
    throw new Error(`Unexpected request: ${url}`);
  };
  try {
    const { stateVersion } = await login.load(session);
    const result = await login.handleEvent(session, {
      event: 'session.login', eventId: 'login-1', stateVersion,
      payload: { username: 'tester', password: 'test-password' },
    });
    assert.equal(result.ok, true);
    assert.equal(loginCalls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('a read sent to the backend receives a server-generated event ID', async () => {
  const session = createSession(1, 'ADMIN', 'test-token');
  const agencies = views.find((view) => view.viewId === 'agencies');
  const originalFetch = globalThis.fetch;
  let request;
  globalThis.fetch = async (url, options) => {
    assert.equal(String(url), 'http://sidec-test.invalid/aegis/v1/events/agency.select');
    request = JSON.parse(options.body);
    return Response.json({ selectedId: 7 });
  };
  try {
    const result = await agencies.handleEvent(session, {
      event: 'agency.select', stateVersion: 0, payload: {}, param: '7',
    });
    assert.equal(result.navigate, 'agency-detail-es');
    assert.match(request.eventId, /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/);
    assert.equal(request.view, 'agencies');
    assert.equal(session.selectedAgency, 7);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('guide draft rejects unavailable references, invalid values, and stale versions without losing the form', async () => {
  const session = createSession();
  session.userId = 1;
  session.roles = ['admin'];
  session.accessToken = 'test-token';
  const requests = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    requests.push(String(url));
    const agency = new URL(url).searchParams.get('agency_id');
    const query = new URL(url).searchParams.get('query');
    if (agency && agency !== '1')
      return Response.json({ code: 'NOT_FOUND' }, { status: 404 });
    return Response.json({ stateVersion: '0', state: {
      'guideForm.number': 'G000001', 'guideForm.date': '2026-11-30',
      'guideForm.agency': agency ?? '', 'guideForm.notes': '', 'guideForm.productquery': '',
      'guideForm.total': '0.00',
      'guideForm.agencies': [{ key: '1', label: 'Agency 1' }],
      'guideForm.products': [{ key: '3', label: 'Product 3', price: '12.50' },
        { key: '4', label: 'Product 4', price: '14.00' }].filter((item) => !query || item.label.includes(query)),
      'guideForm.rates': [{ key: 'r2000', label: '20%' },
        ...(agency ? [{ key: 'r8000', label: '80%' }] : [])],
      'guideForm.catalogNote': '',
    } });
  };
  try {
    const loaded = await guide.load(session);
    assert.equal(loaded.stateVersion, 0);
    const line = session.guideDraft.lines[0];
    const fields = { number: 'G000001', date: '2026-11-30', agency: '1',
      defaultrate: 'r2000', notes: '', productquery: '',
      lines: [[line.id, '3', '2', '12.50', '20']] };
    const send = (name, payload, stateVersion = 0, param) => guide.handleEvent(session,
      { event: name, eventId: `test-${name}`, stateVersion, payload, param });
    const initialRequests = requests.length;
    const missingAgency = await send('guide.agency', { ...fields, agency: '999999' });
    assert.equal(missingAgency.code, 'VALIDATION');
    assert.equal(session.guideDraft.agency, '0');
    assert.equal(requests.length, initialRequests);
    assert.equal((await guide.load(session)).stateVersion, 0);

    for (const lines of [
      [['invented-line', '3', '2', '12.50', '20']],
      [[line.id, '999999', '2', '12.50', '20']],
      [[line.id, '3', '-5', '12.50', '20']],
      [[line.id, '3', '2', '12.50', '999']],
    ]) {
      const rejected = await send('guide.line-change', { lines }, 0, line.id);
      assert.equal(rejected.code, 'VALIDATION');
      assert.equal(session.guideDraftVersion, 0);
      assert.equal(session.guideDraft.lines[0].product, '0');
    }
    assert.equal((await send('guide.agency', { ...fields, date: '9999-99-99' })).code, 'VALIDATION');
    const accepted = await send('guide.agency', fields);
    assert.equal(accepted.ok, true);
    assert.equal(accepted.navigate, undefined);
    assert.ok(accepted.ops.find((op) => op.zoneId === 'defaultrate').state.items.some((rate) => rate.key === 'r8000'));
    assert.equal(accepted.ops.find((op) => op.zoneId === 'total').state.text, '5.00');
    assert.equal(session.guideDraftVersion, 1);
    assert.equal((await guide.load(session)).stateVersion, 1);
    assert.equal((await send('guide.agency', fields)).code, 'STATE_CONFLICT');
    assert.equal((await send('guide.agency', fields, 50)).code, 'STATE_CONFLICT');
    assert.equal(session.guideDraftVersion, 1);
    const searched = await send('guide.find-products', { ...fields, productquery: 'Product 3' }, 1);
    assert.equal(searched.ok, true);
    assert.equal(searched.navigate, undefined);
    assert.deepEqual(searched.ops.find((op) => op.zoneId === 'lines').state.options.map((option) => option.key), ['0', '3']);
    assert.equal(session.guideDraft.productquery, 'Product 3');
    const empty = await send('guide.find-products', { ...fields, productquery: 'unknown' }, 2);
    assert.deepEqual(empty.ops.find((op) => op.zoneId === 'lines').state.options.map((option) => option.key), ['0', '3']);
    const restored = await send('guide.clear-products', { ...fields, productquery: 'unknown' }, 3);
    assert.equal(restored.navigate, undefined);
    assert.equal(restored.ops.find((op) => op.zoneId === 'productquery').state.value, '');
    assert.deepEqual(restored.ops.find((op) => op.zoneId === 'lines').state.options.map((option) => option.key), ['0', '3', '4']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
