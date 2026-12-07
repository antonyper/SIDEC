import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { compileProjection, fillProjection } from '@luxel-framework/gateway';
import { PROTOCOL_VERSION, validateDynamicState } from '@luxel-framework/protocol';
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


const adapter = (id) => views.find((view) => view.viewId === id);
const on = (view, session, event, stateVersion, param, payload = {}, eventId) =>
  adapter(view).handleEvent(session, { event, stateVersion, param, payload, ...(eventId ? { eventId } : {}) });
const zone = (answer, name) => answer.ops.find((op) => op.zoneId === name)?.state;

async function rendered(viewId, snapshot) {
  const config = JSON.parse(await readFile(new URL('../luxel.config.json', import.meta.url), 'utf8'));
  const asset = (suffix) => readFile(new URL('../' + config.assets[viewId + suffix], import.meta.url), 'utf8');
  const [template, slots] = await Promise.all([asset('.html'), asset('.slots.json')]);
  const checked = validateDynamicState({
    vsa: PROTOCOL_VERSION, type: 'DynamicState', viewId,
    stateVersion: snapshot.stateVersion, viewToken: 'test-view-token-check', zones: snapshot.zones,
  });
  assert.equal(checked.ok, true, JSON.stringify(checked.errors));
  return fillProjection(compileProjection(template, JSON.parse(slots)),
    checked.value, 'test-csrf', 'test-resume', snapshot.fill);
}

function guideEditResponse(id) {
  return { stateVersion: '17', state: {
    id, number: 'G' + id, date: '2026-12-07', notes: '', agency: '3', status: 'PARCIALMENTE_LIQUIDADA',
    agencies: [{ key: '3', label: 'Agency' }],
    products: [{ key: '5', label: 'Paper', price: '10.00' }, { key: '7', label: 'Magazine', price: '12.50' }],
    lines: [
      { id: '10', name: 'Paper', product: '5', qty: '10', price: '10.00', rate: '20.00', locked: true },
      { id: '11', name: 'Magazine', product: '7', qty: '5', price: '12.50', rate: '30.00', locked: false },
    ],
  } };
}

test('guide edit posts the rendered ID and database version and preserves protected lines', async (t) => {
  const session = createSession(1, 'OPERADOR', 'test-token');
  session.lang = 'en';
  session.editLoadId = 8;
  const writes = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const request = new URL(url);
    if (request.pathname.endsWith('/guide-edit'))
      return Response.json(guideEditResponse(Number(request.searchParams.get('record_id'))));
    assert.ok(request.pathname.endsWith('/guide.update'));
    writes.push(JSON.parse(options.body));
    return Response.json(writes.length === 1 ? { code: 'VALIDATION', message: "Ya existe otra guía con el número 'G8'." }
      : { selectedId: 8, stateVersion: '18' });
  });
  const first = await adapter('guide-edit').load(session);
  const draft = first.zones.commands.items[0].key;
  const line = first.zones.lines.items[0].key;
  assert.equal(first.zones['locked-lines'].items.length, 1);
  const html = await rendered('guide-edit', first);
  assert.match(html, /Liquidated line/);
  assert.match(html, /Save changes/);
  session.editLoadId = 99;
  await adapter('guide-edit').load(session);
  const payload = { number: 'G8', date: '2026-12-07', notes: 'Retain', agency: '3',
    status: 'parcialmente_liquidada', lines: [[line, '7', '8', '12.50', '30.00']] };
  const forged = await on('guide-edit', session, 'guide.update', 17, 'fabricated', payload, 'forged');
  assert.equal(forged.code, 'FORBIDDEN');
  const badLine = await on('guide-edit', session, 'guide.update', 17, draft,
    { ...payload, lines: [['fake-line', '7', '8', '12.50', '30']] }, 'bad-line');
  assert.equal(badLine.code, 'VALIDATION');
  const duplicate = await on('guide-edit', session, 'guide.update', 17, draft, payload, 'comparison-edit-1');
  assert.match(duplicate.message, /already uses the number/);
  const retry = await on('guide-edit', session, 'guide.update', 17, draft, { ...payload, number: 'G80' }, 'comparison-edit-2');
  assert.equal(retry.navigate, 'catalog-detail');
  assert.equal(writes.length, 2);
  assert.deepEqual(writes[1], {
    eventId: 'comparison-edit-2', view: 'guide-edit', param: 8, stateVersion: '17',
    inputs: { number: 'G80', date: '2026-12-07', notes: 'Retain', agency: '3', status: 'PARCIALMENTE_LIQUIDADA',
      lines: [{ detalle_guia_id: 10, producto_id: 5, cantidad: 10, precio: '10.00', porcentaje_cobro: '20.00' },
        { detalle_guia_id: 11, producto_id: 7, cantidad: 8, precio: '12.50', porcentaje_cobro: '30.00' }] },
  });
});

test('liquidation picker and rows recalculate price and sold totals, then submit against the original guide', async (t) => {
  const session = createSession(1, 'ADMIN', 'test-token');
  const writes = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const request = new URL(url);
    if (request.pathname.endsWith('/liquidation-form')) {
      const id = Number(request.searchParams.get('record_id'));
      return id ? Response.json({ stateVersion: '4', state: {
        id, number: 'G8', agency: 'Agency', date: '2026-12-07', lines: [
          { id: '41', name: 'Paper', qty: 10, price: '10', rate: '20', unit: '2.00' },
          { id: '42', name: 'Magazine', qty: 5, price: '14', rate: '30', unit: '4.20' },
        ],
      } }) : Response.json({ stateVersion: '0', state: { date: '2026-12-07',
        total: 1, choices: [{ id: '8', label: 'G8 — 2026-12-07', agency: 'Agency' }] } });
    }
    assert.ok(request.pathname.endsWith('/liquidation.create'));
    writes.push(JSON.parse(options.body));
    return Response.json({ selectedId: 52, stateVersion: '1' });
  });
  const picker = await adapter('liquidation-form-es').load(session);
  assert.equal(picker.zones.date.value, '2026-12-07');
  assert.ok(!picker.zones.commands.items.length);
  const html = await rendered('liquidation-form-es', picker);
  assert.match(html, /Guía a liquidar/);
  const opened = await on('liquidation-form-es', session, 'liquidation.choose-guide', picker.stateVersion,
    picker.zones.choices.items[0].key);
  const [first, second] = zone(opened, 'lines').items;
  const form = zone(opened, 'commands').items[0].key;
  const edited = await on('liquidation-form-es', session, 'liquidation.line', opened.stateVersion,
    second.key, { lines: [[first.key, '3', '20', '2.00'], [second.key, '0', '40', '4.20']] });
  assert.deepEqual(zone(edited, 'lines').items[1].values, ['0', '40', '5.60']);
  assert.match(zone(edited, 'total').text, /42\.00/);
  const invalid = await on('liquidation-form-es', session, 'liquidation.line', edited.stateVersion,
    first.key, { lines: [[first.key, '11', '20', '2.00'], [second.key, '0', '40', '5.60']] });
  assert.equal(invalid.message, 'La cantidad devuelta no puede ser mayor a la cantidad entregada.');
  const removed = await on('liquidation-form-es', session, 'liquidation.remove-line', edited.stateVersion,
    second.key, { lines: [[first.key, '3', '20', '2.00'], [second.key, '0', '40', '5.60']] });
  session.liquidationLoadId = 88;
  await adapter('liquidation-form-es').load(session);
  const saved = await on('liquidation-form-es', session, 'liquidation.create', removed.stateVersion, form,
    { date: '2026-12-07', notes: '', paid: '5.00', lines: [[first.key, '3', '20', '2.00']] }, 'liquidation-save-1');
  assert.equal(saved.navigate, 'catalog-detail-es');
  assert.deepEqual(writes[0], { eventId: 'liquidation-save-1', view: 'liquidation-form', param: 8,
    stateVersion: '4', inputs: { date: '2026-12-07', notes: '', paid: '5.00',
      lines: [{ detalle_guia_id: 41, cantidad_devuelta: 3, precio_a_liquidar: '2.00' }] } });
});

function detailResponse(id, kind, status) {
  return { stateVersion: 'abc', state: {
    'record.title': kind === 'guides' ? 'Guide G' + id : 'Liquidation #' + id,
    'record.kind': kind === 'guides' ? 'Guide' : 'Liquidation', 'record.agency': 'Agency',
    'record.code': 'G' + id, 'record.date': '2026-12-07', 'record.dateLabel': 'Date',
    'record.status': status, 'record.notes': '—', 'record.notesLabel': 'Notes',
    'record.related': [], 'record.items': [], 'record.total': 0, 'record.page': 1,
    'record.adminActions': [], 'record.editableMovements': [],
    'record.target': { id, kind, status, version: '10' },
  } };
}

test('detail actions depend on status and confirmations keep their own target', async (t) => {
  const session = createSession(1, 'ADMIN', 'test-token');
  const writes = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const request = new URL(url);
    if (request.pathname.endsWith('/catalog-detail')) {
      const id = Number(request.searchParams.get('record_id'));
      const kind = request.searchParams.get('record_kind');
      const status = kind === 'liquidations' ? 'LIQUIDADO'
        : { 1: 'EN_VENTA', 2: 'PARCIALMENTE_LIQUIDADA', 3: 'LIQUIDADA', 4: 'ANULADA' }[id];
      return Response.json(detailResponse(id, kind, status));
    }
    writes.push([request.pathname.split('/').at(-1), JSON.parse(options.body)]);
    return Response.json({ selectedId: writes.at(-1)[1].param, stateVersion: '11' });
  });
  session.selectedRecordKind = 'guides';
  const actions = async (id) => {
    session.selectedRecord = id;
    return adapter('catalog-detail-es').load(session);
  };
  const inSale = await actions(1);
  assert.equal(inSale.zones['flow-annul'].items.length, 1);
  const partial = await actions(2);
  assert.equal(partial.zones['flow-annul'].items.length, 0);
  assert.equal(partial.zones['flow-liquidate'].items.length, 1);
  const liquidated = await actions(3);
  assert.equal(liquidated.zones['flow-edit'].items.length, 1);
  assert.equal(liquidated.zones['flow-liquidate'].items.length, 0);
  const cancelled = await actions(4);
  assert.equal(cancelled.zones['flow-edit'].items.length, 0);
  assert.equal(cancelled.zones['flow-reactivate'].items.length, 1);

  await on('catalog-detail-es', session, 'guide.annul-request', inSale.stateVersion, inSale.zones['flow-annul'].items[0].key);
  const firstConfirm = await adapter('record-confirm-es').load(session);
  await on('catalog-detail-es', session, 'guide.reactivate-request', cancelled.stateVersion,
    cancelled.zones['flow-reactivate'].items[0].key);
  const secondConfirm = await adapter('record-confirm-es').load(session);
  session.selectedRecordKind = 'liquidations';
  const liquidation = await actions(14);
  await on('catalog-detail-es', session, 'liquidation.annul-request', liquidation.stateVersion,
    liquidation.zones['flow-annulliquidation'].items[0].key);
  const thirdConfirm = await adapter('record-confirm-es').load(session);
  for (const [form, event, id] of [[firstConfirm, 'guide.annul', 1],
    [secondConfirm, 'guide.reactivate', 4], [thirdConfirm, 'liquidation.annul', 14]]) {
    const key = form.zones[event.replace('.', '-')].items[0].key;
    const written = await on('record-confirm-es', session, event, form.stateVersion, key, {}, 'confirm-action-' + id);
    assert.equal(written.navigate, 'catalog-detail-es');
    assert.deepEqual(writes.at(-1), [event, { eventId: 'confirm-action-' + id, view: 'record-confirm',
      param: id, stateVersion: '10', inputs: {} }]);
  }
});

test('reports require ADMIN and project values and percentages for the documented Bar component', async (t) => {
  const admin = createSession(1, 'ADMIN', 'test-token');
  const operator = createSession(2, 'OPERADOR', 'test-token');
  const view = adapter('collection-dashboard-es');
  assert.equal(view.mayLoad(admin), true);
  assert.equal(view.mayLoad(operator), false);
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(new URL(url).pathname, '/aegis/v1/views/collection-dashboard');
    return Response.json({ stateVersion: '0', state: {
      estimate: 12500, debt: 6000, late: 2, lateEstimate: 2500,
      months: [['2026-01', 12500]], monthScale: 12500, states: [['EN_VENTA', 2500], ['PENDIENTE_LIQUIDACION', 1000]],
      debtors: [['Agency', 6000]], agencies: [{ id: '2', name: 'Agency', guides: 3, products: 4, amount: 12500 }],
      page: 1, hasNext: false,
    } });
  });
  const loaded = await view.load(admin);
  const { zones } = loaded;
  assert.equal(zones.late.text, '2');
  assert.match(zones.estimate.text, /125\.00/);
  assert.deepEqual(zones.months.items[0].numbers, [12500, 12500]);
  assert.equal(zones.months.items[0].text[0], 'Ene 2026');
  assert.match(zones.states.items[0].text[1], /\(20%\)/);
  assert.deepEqual(zones.states.items[1].numbers, [2500, 1000]);
  const html = await rendered('collection-dashboard-es', loaded);
  assert.match(html, /viewBox="0 0 2500 1"/);
  assert.match(html, /width="1000"/);
  assert.deepEqual(zones['agency-estimates'].items[0].text.slice(0, 3), ['Agency', '3', '4']);
  assert.equal((await on('collection-dashboard-es', operator, 'report.next', 1)).code, 'FORBIDDEN');
});

test('liquidation drafts retain earlier pages when editing an existing guide with more than 30 lines', async (t) => {
  const session = createSession(1, 'ADMIN', 'test-token');
  session.liquidationLoadId = 8;
  let request;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const path = new URL(url);
    if (path.pathname.endsWith('/liquidation.create')) {
      request = JSON.parse(options.body);
      return Response.json({ selectedId: 52, stateVersion: '1' });
    }
    if (!path.searchParams.has('record_id'))
      return Response.json({ stateVersion: '0', state: { date: '2026-12-07', total: 0, choices: [] } });
    return Response.json({ stateVersion: '4', state: { id: 8, number: 'G8', date: '2026-12-07',
      agency: 'Agency', lines: Array.from({ length: 31 }, (_, i) => ({
        id: String(i + 1), name: 'Product ' + (i + 1), qty: 10, price: '10', rate: '20', unit: '2.00',
      })) } });
  });
  const loaded = await adapter('liquidation-form').load(session);
  assert.equal(loaded.zones.lines.items.length, 30);
  const lines = loaded.zones.lines.items.map((line, i) => [line.key, i === 0 ? '3' : '0', '20', '2.00']);
  const next = await on('liquidation-form', session, 'flow.line-next', loaded.stateVersion,
    loaded.zones['line-next'].items[0].key, { lines });
  const last = zone(next, 'lines').items;
  assert.equal(last.length, 1);
  assert.equal(last[0].text[0], 'Product 31');
  const saved = await on('liquidation-form', session, 'liquidation.create', next.stateVersion,
    zone(next, 'commands').items[0].key, { date: '2026-12-07', notes: '', paid: '',
      lines: [[last[0].key, '2', '20', '2.00']] }, 'legacy-many-lines');
  assert.equal(saved.ok, true);
  assert.equal(request.inputs.lines.length, 31);
  assert.equal(request.inputs.lines[0].cantidad_devuelta, 3);
  assert.equal(request.inputs.lines[30].cantidad_devuelta, 2);
});
