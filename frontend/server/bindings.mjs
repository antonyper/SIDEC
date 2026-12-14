import { randomBytes, randomUUID } from 'node:crypto';
import { createDelegatedSessionStore, storeSessions, hashSessionId, clearedSessionCookie } from '@luxel-framework/gateway';
import { languageCookie, languageOf, localizedView } from './language.mjs';
import { localizeError, localizeState } from './translations.mjs';
import { recordFlowZones, selectedFlowBindings } from './selected-flows.mjs';

const sessions = new Map();
const sessionLifetimeMs = 8 * 60 * 60 * 1000;
const pageSize = 20;
const backendUrl = process.env.SIDEC_LUXEL_BACKEND_URL ?? 'http://sidec-backend:8000';
const delegateUrl = process.env.LUXEL_SESSION_DELEGATE_URL ?? `${backendUrl}/aegis/v1/sessions`;
const delegateSecret = process.env.LUXEL_SESSION_DELEGATE_SECRET ?? '';
if (delegateSecret.length < 32) throw new Error('LUXEL_SESSION_DELEGATE_SECRET must contain at least 32 characters');
const validatedSessions = new Map();
function evictLocal(predicate) {
  for (const [id, session] of sessions)
    if (predicate(id, session)) sessions.delete(id);
}
async function delegateCall(operation, body) {
  const response = await fetch(`${delegateUrl}/${operation}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${delegateSecret}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`Session delegate ${operation} failed: HTTP ${response.status}`);
  return response.json();
}
const delegate = {
  open: (key, session) => delegateCall('open', { key, ...session }).then(() => {}),
  async validate(key) {
    const result = await delegateCall('validate', { key });
    if (result?.principal?.userId && typeof result.accessToken !== 'string')
      throw new Error('Session delegate omitted its server credential');
    if (result) validatedSessions.set(key, result);
    else validatedSessions.delete(key);
    return result && { principal: result.principal, createdAt: result.createdAt, expiresAt: result.expiresAt };
  },
  revoke: (key) => delegateCall('revoke', { key }).then(() => {
    validatedSessions.delete(key);
    evictLocal((id) => hashSessionId(id) === key);
  }),
  revokeUser: (userId) => delegateCall('revoke-user', { userId }).then((result) => {
    for (const [key, record] of validatedSessions)
      if (record.principal?.userId === userId) validatedSessions.delete(key);
    evictLocal((_, session) => session.userId === userId);
    return result.count;
  }),
  purge: (now) => delegateCall('purge', { now }).then((result) => {
    for (const [key, record] of validatedSessions)
      if (record.expiresAt <= now) validatedSessions.delete(key);
    evictLocal((_, session) => session.expiresAt <= now);
    return result.count;
  }),
};
export const sessionStore = createDelegatedSessionStore(delegate);
const frameworkSessions = storeSessions(sessionStore);
const currency = Object.fromEntries(['en', 'es'].map((lang) => [lang,
  new Intl.NumberFormat(lang === 'es' ? (process.env.SIDEC_LOCALE ?? 'es-PE') : 'en-US', {
    style: 'currency', currency: process.env.SIDEC_CURRENCY ?? 'PEN',
  })]));
const numbers = { en: new Intl.NumberFormat('en-US'),
  es: new Intl.NumberFormat(process.env.SIDEC_LOCALE ?? 'es-PE') };

export function createSession(userId = null, role = null, accessToken = null, name = null, id = randomUUID()) {
  const session = {
    id, userId, roles: role ? [role.toLowerCase()] : [], accessToken,
    name,
    expiresAt: Date.now() + sessionLifetimeMs, selectedAgency: null,
    pendingAgencyAction: null,
    selectedProduct: null, pendingProductAction: null,
    productStatus: 'ALL', selectedCollection: null, query: '', agencyStatus: 'ALL', page: 1,
    collectionQuery: '', collectionStatus: 'ALL', collectionSort: 'recent', collectionPage: 1,
    catalogFilters: Object.fromEntries(['products', 'guides', 'liquidations', 'inventory']
      .map((view) => [view, { query: '', page: 1 }])),
    selectedRecordKind: null, selectedRecord: null, recordPage: 1,
    selectedMovement: null,
    selectedUser: null, userQuery: '', userPage: 1, userAgencyPage: 1,
    guideStatus: 'ALL',
    guideDraft: null, guideDraftVersion: 0, guideAgencies: new Set(),
    guideRates: new Set(), guideProducts: new Map(), entryUntil: 0, lang: 'es',
  };
  sessions.set(session.id, session);
  return session;
}

function storedSession(id) {
  const session = sessions.get(id);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    sessions.delete(id);
    return null;
  }
  return session;
}

export async function resolveSession(cookieHeader) {
  const resolved = await frameworkSessions.resolveSession(cookieHeader);
  if (!resolved) return null;
  const record = validatedSessions.get(hashSessionId(resolved.id));
  if (!record) return null;
  let local = storedSession(resolved.id);
  if (!local) local = createSession(resolved.userId, resolved.roles?.[0], record.accessToken ?? null,
    resolved.displayName, resolved.id);
  local.userId = resolved.userId;
  local.roles = [...(resolved.roles ?? [])];
  local.name = resolved.displayName ?? null;
  local.accessToken = record.accessToken ?? null;
  local.expiresAt = record.expiresAt;
  local.lang = languageOf(cookieHeader);
  return { ...resolved, name: local.name };
}

export async function fetchRecordPdf(cookie, target, signal) {
  const resolved = await resolveSession(cookie);
  const session = resolved?.userId ? storedSession(resolved.id) : null;
  if (!session?.accessToken) return null;
  if (!target) {
    const pending = session.pdfRequest;
    delete session.pdfRequest;
    if (pending && pending.expires > Date.now()) target = pending.target;
  }
  if (!target) return new Response(null, { status: 404 });
  return fetch(`${backendUrl}/aegis/v1/pdf/${target.kind}/${target.id}`, {
    headers: { Authorization: `Bearer ${session.accessToken}` },
    redirect: 'error', signal,
  });
}

export async function fetchExport(cookie, signal) {
  const resolved = await resolveSession(cookie);
  const session = resolved?.userId ? storedSession(resolved.id) : null;
  if (!session?.accessToken) return null;
  const pending = session.exportRequest;
  delete session.exportRequest;
  if (!pending || pending.expires <= Date.now()) return new Response(null, { status: 404 });
  return fetch(`${backendUrl}/aegis/v1/export`, {
    headers: { Authorization: `Bearer ${session.accessToken}` },
    redirect: 'error', signal,
  });
}

export const startSession = frameworkSessions.startSession;

async function api(path, body, accessToken) {
  const headers = accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
  if (path === 'session/login') headers['X-Aegis-Service'] = process.env.LUXEL_SERVICE_CREDENTIAL ?? delegateSecret;
  const response = await fetch(`${backendUrl}/aegis/v1/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? headers : { ...headers, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const result = await response.json();
  if (!response.ok) {
    const failure = new Error('SIDEC view is unavailable');
    failure.status = response.status;
    throw failure;
  }
  return result;
}

function version(value) {
  if (/^\d+$/.test(value)) return Number(value);
  return Number.parseInt(value.slice(0, 13), 16);
}

function money(cents, language) {
  return currency[language === 'en' ? 'en' : 'es'].format(cents / 100);
}

function guideLinesZone(draft) {
  return { items: draft.lines.map((line) => {
    const quantity = Number(line.qty);
    const price = Number(line.price);
    const rate = Number(line.rate);
    const valid = line.price && line.rate && Number.isFinite(quantity * price * rate);
    return { key: line.id, values: [line.product, line.qty, line.price, line.rate],
      text: valid ? [(quantity * price).toFixed(2), (quantity * price * rate / 100).toFixed(2)] : ['—', '—'] };
  }) };
}

function guideProductOptions(session) {
  return [{ key: '0', text: session.lang === 'es' ? 'Elige un producto' : 'Choose a product' },
    ...session.guideVisibleProducts.map((item) => ({ key: item.key, text: item.label }))];
}

function guideTotal(draft) {
  return draft.lines.reduce((sum, line) => {
    const amount = Number(line.qty) * Number(line.price) * Number(line.rate) / 100;
    return sum + (Number.isFinite(amount) ? amount : 0);
  }, 0).toFixed(2);
}

function localizeCatalogNote(note, language) {
  if (language !== 'es' || !note) return note;
  if (note.startsWith('No products match'))
    return 'No hay productos que coincidan. Usa Mostrar todos los productos para borrar el filtro.';
  if (note === 'No active products are available.') return 'No hay productos activos disponibles.';
  if (note.startsWith('Showing the first 120 active products'))
    return 'Se muestran los primeros 120 productos activos. Refina la búsqueda para encontrar otro producto.';
  const count = /^(\d+) (matching products?|active products available)\.$/.exec(note);
  if (!count) return note;
  const amount = Number(count[1]);
  return count[2].startsWith('matching')
    ? `${amount} producto${amount === 1 ? '' : 's'} encontrado${amount === 1 ? '' : 's'}.`
    : `${amount} producto${amount === 1 ? '' : 's'} activo${amount === 1 ? '' : 's'} disponible${amount === 1 ? '' : 's'}.`;
}

function accountZones(session) {
  const admin = session.roles.includes('admin');
  const es = session.lang === 'es';
  return {
    'account-name': { text: session.name || (es ? 'Personal de SIDEC' : 'SIDEC staff') },
    'account-role': { text: admin ? es ? 'Administrador' : 'Administrator' : es ? 'Operador' : 'Operator' },
    'report-links': { items: admin ? [{ key: 'dashboard', text: localizeError('Reports', session.lang) }] : [] },
  };
}

function zones(viewId, state, session = null) {
  const number = numbers[session?.lang === 'en' ? 'en' : 'es'];
  const formatMoney = (cents) => money(cents, session?.lang);
  if (viewId === 'guide-form') {
    const draft = session.guideDraft;
    return {
      number: { value: draft.number }, date: { value: draft.date },
      agency: { items: [{ key: '0', text: session.lang === 'es' ? 'Elige una agencia' : 'Choose an agency' }, ...state['guideForm.agencies'].map((item) => ({ key: item.key, text: item.label }))], value: draft.agency },
      defaultrate: { items: state['guideForm.rates'].map((item) => ({ key: item.key, text: item.label })), value: draft.defaultrate },
      notes: { value: draft.notes },
      productquery: { value: draft.productquery },
      lines: guideLinesZone(draft),
      total: { text: guideTotal(draft) },
      'catalog-note': { text: localizeCatalogNote(state['guideForm.catalogNote'], session.lang) },
    };
  }
  if (viewId === 'dashboard') return {
    agencies: { text: number.format(state['dashboard.agencies']) },
    guides: { text: number.format(state['dashboard.guides']) },
    collections: { text: number.format(state['dashboard.collections']) },
    pending: { text: number.format(state['dashboard.pending']) },
    outstanding: { text: formatMoney(state['dashboard.outstanding']) },
    'admin-links': { items: state['dashboard.adminLinks'].map((item) => ({ key: item.id, text: item.label })) },
  };
  if (viewId === 'users') return {
    items: { items: state['users.items'].map((item) => { const active = item.status === 'Active';
      return { key: item.id, text: [item.name, item.username, item.role,
        active ? (session.lang === 'es' ? 'Activo' : 'Active') : (session.lang === 'es' ? 'Inactivo' : 'Inactive'),
        active ? 'active' : 'inactive'] }; }) },
    total: { text: number.format(state['users.total']) },
    page: { text: String(state['users.page']) },
  };
  if (viewId === 'user-form') return {
    title: { text: state['userForm.title'] },
    name: { value: state['userForm.name'] },
    username: { value: state['userForm.username'] },
    role: { items: state['userForm.roles'].map((item) => ({ key: item.key, text: item.label })),
      value: state['userForm.role'] },
  };
  if (viewId === 'user-detail') return {
    name: { text: state['user.name'] }, username: { text: state['user.username'] },
    role: { text: state['user.role'] }, status: { text: state['user.status'] },
    'access-rows': { items: state['user.accessRows'].map((item) => ({ key: item.id,
      text: [item.code, item.name, item.assigned, item.action] })) },
    total: { text: number.format(state['user.total']) },
    page: { text: String(state['user.page']) },
  };
  if (viewId === 'movement-form') return {
    title: { text: state['movement.title'] },
    product: { text: state['movement.product'] },
    // Luxel item keys must be lowercase ([a-z0-9][a-z0-9_-]{0,31}); the backend codes are uppercase.
    type: { items: state['movement.types'].map((item) => ({ key: item.key.toLowerCase(), text: item.label })),
      value: state['movement.type'].toLowerCase() },
    quantity: { value: state['movement.quantity'] },
    date: { value: state['movement.date'] },
    notes: { value: state['movement.notes'] },
  };
  if (viewId === 'collections') return {
    items: { items: state['collections.items'].map((item) => ({ key: item.id,
      text: [item.guide, item.agency, item.status, formatMoney(item.amount), formatMoney(item.paid), formatMoney(item.pending)] })) },
    total: { text: number.format(state['collections.total']) },
    page: { text: String(state['collections.page']) },
    'pending-total': { text: formatMoney(state['collections.pendingTotal']) },
    status: { items: state['collections.statuses'].map((item) => ({ key: item.key.toLowerCase(), text: item.label })),
      value: session?.collectionStatus.toLowerCase() ?? 'all' },
    sort: { items: state['collections.sorts'].map((item) => ({ key: item.key, text: item.label })),
      value: session?.collectionSort ?? 'recent' },
  };
  if (viewId === 'agencies') return {
    items: { items: state['agencies.items'].map((item) => { const active = item.status === 'ACTIVO';
      return { key: item.id, text: [item.code, item.name, item.owner, item.agent, item.phone,
        active ? (session.lang === 'es' ? 'Activa' : 'Active') : (session.lang === 'es' ? 'Inactiva' : 'Inactive'),
        active ? 'active' : 'inactive'] }; }) },
    total: { text: String(state['agencies.total']) },
    page: { text: String(state['agencies.page']) },
    status: { items: state['agencies.statuses'].map((item) => ({
      key: item.key.toLowerCase(), text: item.label })),
      value: session?.agencyStatus.toLowerCase() ?? 'all' },
  };
  if (viewId === 'products') return {
    items: { items: state['products.items'].map((item) => ({ key: item.id,
      text: [item.code, item.name, item.category, formatMoney(item.price), item.status] })) },
    total: { text: String(state['products.total']) },
    page: { text: String(state['products.page']) },
    status: { items: state['products.statuses'].map((item) => ({
      key: item.key.toLowerCase(), text: item.label })),
      value: session?.productStatus.toLowerCase() ?? 'all' },
  };
  if (['guides', 'liquidations', 'inventory'].includes(viewId)) return {
    items: { items: state['catalog.items'].map((item) => ({ key: item.id,
      text: [item.code, item.name, item.detail, item.status, item.amount] })) },
    total: { text: number.format(state['catalog.total']) },
    page: { text: String(state['catalog.page']) },
    ...(viewId === 'guides' ? { status: {
      items: state['catalog.statuses'].map((item) => ({ key: item.key.toLowerCase(), text: item.label })),
      value: session?.guideStatus.toLowerCase() ?? 'all',
    } } : {}),
  };
  if (viewId === 'catalog-detail') return {
    title: { text: state['record.title'] },
    kind: { text: state['record.kind'] },
    code: { text: state['record.code'] },
    date: { text: state['record.date'] },
    'date-label': { text: state['record.dateLabel'] },
    status: { text: state['record.status'] },
    notes: { text: state['record.notes'] },
    'notes-label': { text: state['record.notesLabel'] },
    agency: { text: state['record.agency'] ?? '' },
    related: { items: state['record.related'].map((item) => ({ key: item.id, text: item.label })) },
    ...recordFlowZones(state, session, formatMoney),
    'movement-actions': { items: state['record.adminActions'].map((item) => ({
      key: item.id, text: item.label })) },
    'editable-movements': { items: state['record.editableMovements'].map((item) => ({
      key: item.id, text: item.label })) },
    total: { text: number.format(state['record.total']) },
    page: { text: String(state['record.page']) },
  };
  if (viewId === 'agency-detail') return {
    name: { text: state['agency.name'] }, code: { text: state['agency.code'] },
    address: { text: state['agency.address'] }, status: { text: state['agency.status'] },
    owner: { text: state['agency.owner'] }, agent: { text: state['agency.agent'] },
    phone: { text: state['agency.phone'] },
    collections: { items: state['agency.collections'].map((item) => ({ key: item.id, text: item.label })) },
  };
  if (viewId === 'agency-form') return {
    title: { text: state['agencyForm.title'] },
    summary: { text: state['agencyForm.summary'] },
    name: { value: state['agencyForm.name'] }, owner: { value: state['agencyForm.owner'] },
    agent: { value: state['agencyForm.agent'] }, phone: { value: state['agencyForm.phone'] },
    address: { value: state['agencyForm.address'] },
  };
  if (viewId === 'agency-confirm') return {
    name: { text: state['agencyConfirm.name'] },
    status: { text: state['agencyConfirm.status'] },
    action: { text: session?.pendingAgencyAction === 'delete' ? 'Delete agency' :
      session?.pendingAgencyAction === 'deactivate' ? 'Deactivate agency' : 'Reactivate agency' },
  };
  if (viewId === 'product-detail') return {
    name: { text: state['product.name'] }, code: { text: state['product.code'] },
    category: { text: state['product.category'] },
    price: { text: formatMoney(state['product.price']) }, status: { text: state['product.status'] },
  };
  if (viewId === 'product-form') return {
    title: { text: state['productForm.title'] },
    summary: { text: state['productForm.summary'] },
    name: { value: state['productForm.name'] },
    category: { value: state['productForm.category'] },
    price: { value: state['productForm.price'] },
  };
  if (viewId === 'product-confirm') return {
    name: { text: state['productConfirm.name'] },
    status: { text: state['productConfirm.status'] },
    action: { text: session?.pendingProductAction === 'delete' ? 'Delete product' :
      session?.pendingProductAction === 'deactivate' ? 'Deactivate product' : 'Reactivate product' },
  };
  if (viewId === 'collection-payment') return {
    agency: { text: state['payment.agency'] },
    amount: { text: formatMoney(state['payment.amount']) },
    current: { text: formatMoney(state['payment.current']) },
    status: { text: state['payment.status'] },
  };
  return {
    agency: { text: state['collection.agency'] }, amount: { text: formatMoney(state['collection.amount']) },
    paid: { text: formatMoney(state['collection.paid']) }, pending: { text: formatMoney(state['collection.pending']) },
    status: { text: state['collection.status'] },
  };
}

async function readView(viewId, session) {
  const params = new URLSearchParams();
  if (viewId === 'agencies') {
    params.set('query', session.query);
    params.set('status', session.agencyStatus);
    params.set('page', String(session.page));
    params.set('size', String(pageSize));
  } else if (viewId === 'collections') {
    params.set('query', session.collectionQuery);
    params.set('status', session.collectionStatus);
    params.set('sort', session.collectionSort);
    params.set('page', String(session.collectionPage));
    params.set('size', String(pageSize));
  } else if (viewId === 'products') {
    const filter = session.catalogFilters.products;
    params.set('query', filter.query);
    params.set('status', session.productStatus);
    params.set('page', String(filter.page));
    params.set('size', String(pageSize));
  } else if (['guides', 'liquidations', 'inventory'].includes(viewId)) {
    const filter = session.catalogFilters[viewId];
    params.set('query', filter.query);
    if (viewId === 'guides') params.set('status', session.guideStatus);
    params.set('page', String(filter.page));
    params.set('size', String(pageSize));
  } else if (viewId === 'catalog-detail') {
    if (!session.selectedRecordKind || !session.selectedRecord) throw new Error('No record selected');
    params.set('record_kind', session.selectedRecordKind);
    params.set('record_id', String(session.selectedRecord));
    params.set('page', String(session.recordPage));
    params.set('size', String(pageSize));
  } else if (['agency-detail', 'agency-form', 'agency-confirm'].includes(viewId)) {
    if (!session.selectedAgency && viewId !== 'agency-form') throw new Error('No agency selected');
    if (session.selectedAgency) params.set('agency_id', String(session.selectedAgency));
  } else if (['product-detail', 'product-form', 'product-confirm'].includes(viewId)) {
    if (!session.selectedProduct && viewId !== 'product-form') throw new Error('No product selected');
    if (session.selectedProduct) params.set('product_id', String(session.selectedProduct));
  } else if (viewId === 'collection-detail' || viewId === 'collection-payment') {
    if (!session.selectedCollection) throw new Error('No collection selected');
    params.set('collection_id', String(session.selectedCollection));
  } else if (viewId === 'users') {
    params.set('query', session.userQuery);
    params.set('page', String(session.userPage));
    params.set('size', String(pageSize));
  } else if (viewId === 'user-form' || viewId === 'user-detail') {
    if (!session.selectedUser && viewId !== 'user-form') throw new Error('No user selected');
    if (session.selectedUser) params.set('record_id', String(session.selectedUser));
    if (viewId === 'user-detail') {
      params.set('page', String(session.userAgencyPage));
      params.set('size', String(pageSize));
    }
  } else if (viewId === 'movement-form') {
    if (session.selectedRecordKind !== 'inventory' || !session.selectedRecord)
      throw new Error('No inventory product selected');
    params.set('record_id', String(session.selectedRecord));
    if (session.selectedMovement) params.set('movement_id', String(session.selectedMovement));
  } else if (viewId === 'guide-form' && session.guideDraft?.agency !== '0' &&
             session.guideAgencies.has(session.guideDraft?.agency)) {
    params.set('agency_id', session.guideDraft.agency);
    if (session.guideDraft.productquery) params.set('query', session.guideDraft.productquery);
  } else if (viewId === 'guide-form' && session.guideDraft?.productquery) {
    params.set('query', session.guideDraft.productquery);
  }
  let result;
  try {
    result = await api(`views/${viewId}?${params}`, undefined, session.accessToken);
  } catch (failure) {
    if (viewId !== 'guide-form' || failure.status !== 404 || !params.has('agency_id')) throw failure;
    session.guideDraft.agency = '0';
    params.delete('agency_id');
    result = await api(`views/${viewId}?${params}`, undefined, session.accessToken);
  }
  if (viewId === 'guide-form') {
    session.guideAgencies = new Set(result.state['guideForm.agencies'].map((item) => item.key));
    session.guideRates = new Set(result.state['guideForm.rates'].map((item) => item.key));
    if (session.guideDraft && session.guideDraft.agency !== '0' &&
        !session.guideAgencies.has(session.guideDraft.agency)) session.guideDraft.agency = '0';
    if (session.guideDraft && !session.guideRates.has(session.guideDraft.defaultrate))
      session.guideDraft.defaultrate = 'r2000';
    const selected = (session.guideDraft?.lines ?? []).map((line) => session.guideProducts.get(line.product))
      .filter(Boolean);
    const visible = new Map([...selected, ...result.state['guideForm.products']]
      .map((item) => [item.key, item]));
    session.guideVisibleProducts = [...visible.values()].slice(0, 120);
    session.guideProducts = new Map([...session.guideProducts,
      ...result.state['guideForm.products'].map((item) => [item.key, item])]);
    session.guideDraft ??= { number: result.state['guideForm.number'], date: result.state['guideForm.date'],
      agency: '0', defaultrate: 'r2000', notes: '', productquery: '',
      lines: [{ id: randomBytes(12).toString('hex'), product: '0', qty: '1', price: '', rate: '20' }] };
  }
  const displayState = localizeState(result.state, session.lang);
  return { stateVersion: viewId === 'guide-form' ? session.guideDraftVersion : version(result.stateVersion),
    ...(viewId === 'guide-form' ? { fill: { lines: { options: [
      ...guideProductOptions(session),
    ] } } } : {}),
    zones: {
    ...zones(viewId, displayState, session),
    ...accountZones(session),
  } };
}

function error(code, message, recovery = 'none') {
  return { ok: false, code, message, recovery };
}

function changed(previousVersion, current, message) {
  return {
    ok: true, fromVersion: previousVersion, stateVersion: previousVersion + 1,
    replayed: false,
    ops: [
      ...Object.entries(current.zones).map(([zoneId, state]) => ({ op: 'set', zoneId, state })),
      ...(message ? [{ op: 'set', zoneId: 'result', state: { status: 'success', text: message } }] : []),
    ],
  };
}

async function navigation(session, event) {
  const target = { 'nav.dashboard': 'dashboard', 'nav.agencies': 'agencies',
    'nav.collections': 'collections', 'nav.products': 'products', 'nav.guides': 'guides',
    'nav.liquidations': 'liquidations', 'nav.inventory': 'inventory',
    'nav.users': 'users', 'nav.reports': 'collection-dashboard',
    'session.logout': 'login' }[event.event];
  if (!target) return null;
  if (target === 'users' && !session.roles.includes('admin')) return null;
  if (target === 'collection-dashboard') {
    if (!session.roles.includes('admin') || event.param !== 'dashboard')
      return error('FORBIDDEN', 'Administrator access required.');
    session.reportPage = 1;
  }
  session.entryUntil = 0;
  const logout = event.event === 'session.logout';
  if (logout) {
    await sessionStore.logout(session.id);
    sessions.delete(session.id);
  }
  return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
    replayed: false, ops: [{ op: 'set', zoneId: 'result', state: { status: 'idle' } }],
    navigate: target, ...(logout ? { setCookies: [clearedSessionCookie()] } : {}) };
}

const login = {
  viewId: 'login', public: true,
  async load() { return { stateVersion: 0, zones: {} }; },
  async handleEvent(session, event) {
    if (event.event !== 'session.login' ||
        typeof event.payload.username !== 'string' || typeof event.payload.password !== 'string') {
      return error('VALIDATION', 'Enter a username and password.');
    }
    try {
      const result = await api('session/login', {
        username: event.payload.username, password: event.payload.password,
      });
      const { record, setCookie } = await frameworkSessions.login(session.id, {
        userId: String(result.userId), roles: [result.role.toLowerCase()], displayName: result.name,
      });
      const rotated = createSession(String(result.userId), result.role, result.accessToken, result.name, record.id);
      rotated.entryUntil = Date.now() + 3000;
      sessions.delete(session.id);
      return { ok: true, fromVersion: event.stateVersion, stateVersion: 1, replayed: false,
        ops: [{ op: 'set', zoneId: 'result', state: { status: 'idle' } }],
        navigate: 'dashboard', setCookies: [setCookie] };
    } catch {
      return error('VALIDATION', 'Sign in failed. Check your credentials.');
    }
  },
};

const dashboard = {
  viewId: 'dashboard',
  async load(session) {
    const current = storedSession(session.id);
    const view = await readView('dashboard', current);
    if (current.entryUntil > Date.now())
      view.zones['entry-indicator'] = { status: 'success',
        text: localizeError('Entering workspace', current.lang) };
    return view;
  },
  async handleEvent(session, event) {
    const current = storedSession(session.id);
    if (!current) return error('UNAUTHENTICATED', 'Session expired.');
    return (await navigation(current, event)) ?? error('VALIDATION', 'Action unavailable.');
  },
};

const agencies = {
  viewId: 'agencies',
  load(session) { return readView('agencies', storedSession(session.id)); },
  async handleEvent(session, event) {
    const current = storedSession(session.id);
    if (!current) return error('UNAUTHENTICATED', 'Session expired.');
    const route = await navigation(current, event);
    if (route) return route;
    if (event.event === 'agency.select') {
      const selectedId = Number(event.param);
      if (!Number.isSafeInteger(selectedId) || selectedId <= 0) return error('VALIDATION', 'Invalid agency.');
      const result = await api('events/agency.select', {
        eventId: 'eventId' in event ? event.eventId : randomUUID(), view: 'agencies', stateVersion: String(event.stateVersion),
        inputs: {}, param: selectedId,
      }, current.accessToken);
      if (result.code) return error('FORBIDDEN', result.message);
      current.selectedAgency = result.selectedId;
      return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
        replayed: false, ops: [{ op: 'set', zoneId: 'result', state: { status: 'idle' } }], navigate: 'agency-detail' };
    }
    if (event.event === 'agency.new') {
      current.selectedAgency = null;
      return { ok: true, fromVersion: event.stateVersion,
        stateVersion: event.stateVersion + 1, replayed: false, ops: [], navigate: 'agency-form' };
    }
    if (event.event === 'agencies.search') {
      if (typeof event.payload.query !== 'string' || event.payload.query.length > 80 ||
          !['all', 'activo', 'inactivo'].includes(event.payload.status))
        return error('VALIDATION', 'Invalid search.');
      current.query = event.payload.query;
      current.agencyStatus = event.payload.status.toUpperCase();
      current.page = 1;
    } else if (event.event === 'agencies.next') {
      current.page += 1;
    } else if (event.event === 'agencies.previous') {
      current.page = Math.max(1, current.page - 1);
    } else return error('VALIDATION', 'Action unavailable.');
    const updated = await readView('agencies', current);
    if (event.event === 'agencies.next' && !updated.zones.items.items.length) {
      current.page -= 1;
      return error('VALIDATION', 'No more agencies.');
    }
    return changed(event.stateVersion, updated);
  },
};

const products = {
  viewId: 'products',
  load(session) { return readView('products', storedSession(session.id)); },
  async handleEvent(session, event) {
    const current = storedSession(session.id);
    if (!current) return error('UNAUTHENTICATED', 'Session expired.');
    const route = await navigation(current, event);
    if (route) return route;
    if (event.event === 'product.select') {
      const selectedId = Number(event.param);
      if (!Number.isSafeInteger(selectedId) || selectedId <= 0) return error('VALIDATION', 'Invalid product.');
      const result = await api('events/product.select', {
        eventId: 'eventId' in event ? event.eventId : randomUUID(), view: 'products', stateVersion: String(event.stateVersion),
        inputs: {}, param: selectedId,
      }, current.accessToken);
      if (result.code) return error('FORBIDDEN', result.message);
      current.selectedProduct = result.selectedId;
      return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
        replayed: false, ops: [{ op: 'set', zoneId: 'result', state: { status: 'idle' } }], navigate: 'product-detail' };
    }
    if (event.event === 'product.new') {
      current.selectedProduct = null;
      return { ok: true, fromVersion: event.stateVersion,
        stateVersion: event.stateVersion + 1, replayed: false, ops: [], navigate: 'product-form' };
    }
    if (event.event === 'products.search') {
      if (typeof event.payload.query !== 'string' || event.payload.query.length > 80 ||
          !['all', 'activo', 'inactivo'].includes(event.payload.status))
        return error('VALIDATION', 'Invalid search.');
      current.catalogFilters.products.query = event.payload.query;
      current.productStatus = event.payload.status.toUpperCase();
      current.catalogFilters.products.page = 1;
    } else if (event.event === 'products.next') {
      current.catalogFilters.products.page += 1;
    } else if (event.event === 'products.previous') {
      current.catalogFilters.products.page = Math.max(1, current.catalogFilters.products.page - 1);
    } else return error('VALIDATION', 'Action unavailable.');
    const updated = await readView('products', current);
    if (event.event === 'products.next' && !updated.zones.items.items.length) {
      current.catalogFilters.products.page -= 1;
      return error('VALIDATION', 'No more products.');
    }
    return changed(event.stateVersion, updated);
  },
};

const collections = {
  viewId: 'collections',
  load(session) { return readView('collections', storedSession(session.id)); },
  async handleEvent(session, event) {
    const current = storedSession(session.id);
    if (!current) return error('UNAUTHENTICATED', 'Session expired.');
    const route = await navigation(current, event);
    if (route) return route;
    if (event.event === 'collection.open') {
      const selectedId = Number(event.param);
      if (!Number.isSafeInteger(selectedId) || selectedId <= 0) return error('VALIDATION', 'Invalid collection.');
      const result = await api('events/collection.open', {
        eventId: 'eventId' in event ? event.eventId : randomUUID(), view: 'collections', stateVersion: String(event.stateVersion),
        inputs: {}, param: selectedId,
      }, current.accessToken);
      if (result.code) return error('FORBIDDEN', result.message);
      current.selectedCollection = result.selectedId;
      return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
        replayed: false, ops: [{ op: 'set', zoneId: 'result', state: { status: 'idle' } }], navigate: 'collection-detail' };
    }
    if (event.event === 'collections.search') {
      const { query, status, sort } = event.payload;
      if (typeof query !== 'string' || query.length > 80 ||
          !['all', 'pendiente', 'cobrado', 'anulada'].includes(status) ||
          !['recent', 'oldest', 'pending-high', 'pending-low'].includes(sort)) {
        return error('VALIDATION', 'Invalid collection filters.');
      }
      current.collectionQuery = query;
      current.collectionStatus = status.toUpperCase();
      current.collectionSort = sort;
      current.collectionPage = 1;
    } else if (event.event === 'collections.next') {
      current.collectionPage += 1;
    } else if (event.event === 'collections.previous') {
      current.collectionPage = Math.max(1, current.collectionPage - 1);
    } else return error('VALIDATION', 'Action unavailable.');
    const updated = await readView('collections', current);
    if (event.event === 'collections.next' && !updated.zones.items.items.length) {
      current.collectionPage -= 1;
      return error('VALIDATION', 'No more collections.');
    }
    return changed(event.stateVersion, updated);
  },
};

const agencyDetail = {
  viewId: 'agency-detail',
  load(session) { return readView('agency-detail', storedSession(session.id)); },
  async handleEvent(session, event) {
    const current = storedSession(session.id);
    if (!current) return error('UNAUTHENTICATED', 'Session expired.');
    const route = await navigation(current, event);
    if (route) return route;
    if (event.event === 'agency.edit') {
      return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
        replayed: false, ops: [], navigate: 'agency-form' };
    }
    if (event.event === 'agency.change-status-request' || event.event === 'agency.delete-request') {
      const detail = await api(`views/agency-detail?agency_id=${current.selectedAgency}`,
        undefined, current.accessToken);
      if (version(detail.stateVersion) !== event.stateVersion)
        return error('STATE_CONFLICT', 'This agency changed. Reload and try again.', 'refresh');
      current.pendingAgencyAction = event.event === 'agency.delete-request' ? 'delete' :
        detail.state['agency.status'] === 'ACTIVO' ? 'deactivate' : 'reactivate';
      return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
        replayed: false, ops: [], navigate: 'agency-confirm' };
    }
    if (event.event !== 'collection.select') return error('VALIDATION', 'Action unavailable.');
    const selectedId = Number(event.param);
    if (!Number.isSafeInteger(selectedId) || selectedId <= 0) return error('VALIDATION', 'Invalid collection.');
    const result = await api('events/collection.select', {
      eventId: 'eventId' in event ? event.eventId : randomUUID(), view: 'agency-detail', stateVersion: String(event.stateVersion),
      inputs: {}, param: selectedId,
    }, current.accessToken);
    if (result.code) return error('FORBIDDEN', result.message);
    current.selectedCollection = result.selectedId;
    return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
      replayed: false, ops: [{ op: 'set', zoneId: 'result', state: { status: 'idle' } }], navigate: 'collection-detail' };
  },
};

const agencyForm = {
  viewId: 'agency-form',
  load(session) { return readView('agency-form', storedSession(session.id)); },
  async handleEvent(session, event) {
    const current = storedSession(session.id);
    if (!current) return error('UNAUTHENTICATED', 'Session expired.');
    const route = await navigation(current, event);
    if (route) return route;
    if (event.event === 'agency.cancel') return { ok: true,
      fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
      replayed: false, ops: [], navigate: current.selectedAgency ? 'agency-detail' : 'agencies' };
    if (event.event !== 'agency.save') return error('VALIDATION', 'Action unavailable.');
    try {
      const result = await api('events/agency.save', {
        eventId: event.eventId, view: 'agency-form', stateVersion: String(event.stateVersion),
        inputs: event.payload, param: current.selectedAgency,
      }, current.accessToken);
      if (result.code === 'STATE_CONFLICT') return error('STATE_CONFLICT', result.message, 'refresh');
      if (result.code) return error('VALIDATION', result.message);
      current.selectedAgency = result.selectedId;
      return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
        replayed: false, ops: [], navigate: 'agency-detail' };
    } catch { return error('VALIDATION', 'Agency could not be saved.'); }
  },
};

const agencyConfirm = {
  viewId: 'agency-confirm',
  load(session) { return readView('agency-confirm', storedSession(session.id)); },
  async handleEvent(session, event) {
    const current = storedSession(session.id);
    if (!current) return error('UNAUTHENTICATED', 'Session expired.');
    const route = await navigation(current, event);
    if (route) return route;
    if (event.event === 'agency.cancel') {
      current.pendingAgencyAction = null;
      return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
        replayed: false, ops: [], navigate: 'agency-detail' };
    }
    if (event.event !== 'agency.confirm' || !current.pendingAgencyAction)
      return error('VALIDATION', 'Action unavailable.');
    const result = await api('events/agency.confirm', {
      eventId: event.eventId, view: 'agency-confirm', stateVersion: String(event.stateVersion),
      inputs: { action: current.pendingAgencyAction }, param: current.selectedAgency,
    }, current.accessToken);
    if (result.code === 'STATE_CONFLICT') return error('STATE_CONFLICT', result.message, 'refresh');
    if (result.code) return error('VALIDATION', result.message);
    current.pendingAgencyAction = null;
    if (result.deleted) current.selectedAgency = null;
    return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
      replayed: false, ops: [], navigate: result.deleted ? 'agencies' : 'agency-detail' };
  },
};

const productDetail = {
  viewId: 'product-detail',
  load(session) { return readView('product-detail', storedSession(session.id)); },
  async handleEvent(session, event) {
    const current = storedSession(session.id);
    if (!current) return error('UNAUTHENTICATED', 'Session expired.');
    const route = await navigation(current, event);
    if (route) return route;
    if (event.event === 'product.edit') {
      return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
        replayed: false, ops: [], navigate: 'product-form' };
    }
    if (event.event === 'product.change-status-request' || event.event === 'product.delete-request') {
      const detail = await api(`views/product-detail?product_id=${current.selectedProduct}`,
        undefined, current.accessToken);
      if (version(detail.stateVersion) !== event.stateVersion)
        return error('STATE_CONFLICT', 'This product changed. Reload and try again.', 'refresh');
      current.pendingProductAction = event.event === 'product.delete-request' ? 'delete' :
        detail.state['product.status'] === 'ACTIVO' ? 'deactivate' : 'reactivate';
      return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
        replayed: false, ops: [], navigate: 'product-confirm' };
    }
    return error('VALIDATION', 'Action unavailable.');
  },
};

const productForm = {
  viewId: 'product-form',
  load(session) { return readView('product-form', storedSession(session.id)); },
  async handleEvent(session, event) {
    const current = storedSession(session.id);
    if (!current) return error('UNAUTHENTICATED', 'Session expired.');
    const route = await navigation(current, event);
    if (route) return route;
    if (event.event === 'product.cancel') return { ok: true,
      fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
      replayed: false, ops: [], navigate: current.selectedProduct ? 'product-detail' : 'products' };
    if (event.event !== 'product.save') return error('VALIDATION', 'Action unavailable.');
    try {
      const result = await api('events/product.save', {
        eventId: event.eventId, view: 'product-form', stateVersion: String(event.stateVersion),
        inputs: event.payload, param: current.selectedProduct,
      }, current.accessToken);
      if (result.code === 'STATE_CONFLICT') return error('STATE_CONFLICT', result.message, 'refresh');
      if (result.code) return error('VALIDATION', result.message);
      current.selectedProduct = result.selectedId;
      return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
        replayed: false, ops: [], navigate: 'product-detail' };
    } catch { return error('VALIDATION', 'Product could not be saved.'); }
  },
};

const productConfirm = {
  viewId: 'product-confirm',
  load(session) { return readView('product-confirm', storedSession(session.id)); },
  async handleEvent(session, event) {
    const current = storedSession(session.id);
    if (!current) return error('UNAUTHENTICATED', 'Session expired.');
    const route = await navigation(current, event);
    if (route) return route;
    if (event.event === 'product.cancel') {
      current.pendingProductAction = null;
      return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
        replayed: false, ops: [], navigate: 'product-detail' };
    }
    if (event.event !== 'product.confirm' || !current.pendingProductAction)
      return error('VALIDATION', 'Action unavailable.');
    const result = await api('events/product.confirm', {
      eventId: event.eventId, view: 'product-confirm', stateVersion: String(event.stateVersion),
      inputs: { action: current.pendingProductAction }, param: current.selectedProduct,
    }, current.accessToken);
    if (result.code === 'STATE_CONFLICT') return error('STATE_CONFLICT', result.message, 'refresh');
    if (result.code) return error('VALIDATION', result.message);
    current.pendingProductAction = null;
    if (result.deleted) current.selectedProduct = null;
    return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
      replayed: false, ops: [], navigate: result.deleted ? 'products' : 'product-detail' };
  },
};

const collectionDetail = {
  viewId: 'collection-detail',
  load(session) { return readView('collection-detail', storedSession(session.id)); },
  async handleEvent(session, event) {
    const current = storedSession(session.id);
    if (!current) return error('UNAUTHENTICATED', 'Session expired.');
    const route = await navigation(current, event);
    if (route) return route;
    if (event.event === 'collection.payment-request' && current.selectedCollection)
      return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
        replayed: false, ops: [], navigate: 'collection-payment' };
    if (event.event !== 'collection.mark-collected' || !current.selectedCollection) return error('VALIDATION', 'Action unavailable.');
    const result = await api('events/collection.mark-collected', {
      eventId: event.eventId, view: 'collection-detail', stateVersion: String(event.stateVersion),
      inputs: {}, param: current.selectedCollection,
    }, current.accessToken);
    if (result.code === 'STATE_CONFLICT') return error('STATE_CONFLICT', result.message, 'refresh');
    if (result.code === 'EVENT_MISMATCH') return error('IDEMPOTENCY_MISMATCH', result.message);
    if (result.code) return error('FORBIDDEN', result.message);
    const state = zones('collection-detail', {
      'collection.agency': '', 'collection.amount': 0,
      'collection.paid': result.changes['collection.paid'],
      'collection.pending': result.changes['collection.pending'],
      'collection.status': result.changes['collection.status'],
    });
    return { ok: true, fromVersion: event.stateVersion, stateVersion: version(result.stateVersion),
      replayed: false, ops: [
        { op: 'set', zoneId: 'paid', state: state.paid },
        { op: 'set', zoneId: 'pending', state: state.pending },
        { op: 'set', zoneId: 'status', state: state.status },
        { op: 'set', zoneId: 'result', state: { status: 'success', text: 'Collection marked as paid.' } },
      ] };
  },
};

const collectionPayment = {
  viewId: 'collection-payment',
  load(session) { return readView('collection-payment', storedSession(session.id)); },
  async handleEvent(session, event) {
    const current = storedSession(session.id);
    if (!current) return error('UNAUTHENTICATED', 'Session expired.');
    const route = await navigation(current, event);
    if (route) return route;
    if (event.event === 'collection.cancel') return { ok: true,
      fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
      replayed: false, ops: [], navigate: 'collection-detail' };
    if (event.event !== 'collection.payment' || !current.selectedCollection)
      return error('VALIDATION', 'Action unavailable.');
    const result = await api('events/collection.payment', {
      eventId: event.eventId, view: 'collection-payment', stateVersion: String(event.stateVersion),
      inputs: event.payload, param: current.selectedCollection,
    }, current.accessToken);
    if (result.code === 'STATE_CONFLICT') return error('STATE_CONFLICT', result.message, 'refresh');
    if (result.code) return error('VALIDATION', result.message);
    return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
      replayed: false, ops: [], navigate: 'collection-detail' };
  },
};

function catalogView(viewId) {
  return {
    viewId,
    load(session) { return readView(viewId, storedSession(session.id)); },
    async handleEvent(session, event) {
      const current = storedSession(session.id);
      if (!current) return error('UNAUTHENTICATED', 'Session expired.');
      const route = await navigation(current, event);
      if (route) return route;
      if (viewId === 'guides' && event.event === 'guide.new') {
        current.guideDraft = null;
        current.guideDraftVersion = 0;
        current.guideAgencies = new Set();
        current.guideRates = new Set();
        current.guideProducts = new Map();
        return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
          replayed: false, ops: [], navigate: 'guide-form' };
      }
      if (viewId === 'liquidations' && event.event === 'liquidation.new') {
        current.liquidationLoadId = null;
        current.liquidationPicker = { query: '', page: 1 };
        return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
          replayed: false, ops: [], navigate: 'liquidation-form' };
      }
      if (viewId === 'liquidations' && event.event === 'liquidation.batch') {
        current.batchDraftKey = null;
        return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
          replayed: false, ops: [], navigate: 'liquidation-batch' };
      }
      if (event.event === `${viewId}.open`) {
        const selectedId = Number(event.param);
        if (!Number.isSafeInteger(selectedId) || selectedId <= 0)
          return error('VALIDATION', 'Invalid record.');
        current.selectedRecordKind = viewId;
        current.selectedRecord = selectedId;
        current.recordPage = 1;
        try {
          await readView('catalog-detail', current);
        } catch {
          current.selectedRecordKind = null;
          current.selectedRecord = null;
          return error('FORBIDDEN', 'Record unavailable.');
        }
        return { ok: true, fromVersion: event.stateVersion,
          stateVersion: event.stateVersion + 1, replayed: false, ops: [],
          navigate: 'catalog-detail' };
      }
      const filter = current.catalogFilters[viewId];
      if (event.event === `${viewId}.search`) {
        if (typeof event.payload.query !== 'string' || event.payload.query.length > 80)
          return error('VALIDATION', 'Invalid search.');
        if (viewId === 'guides') {
          if (!['all', 'en_venta', 'pendiente_liquidacion', 'parcialmente_liquidada',
            'liquidada', 'anulada'].includes(event.payload.status))
            return error('VALIDATION', 'Invalid guide status.');
          current.guideStatus = event.payload.status.toUpperCase();
        }
        filter.query = event.payload.query;
        filter.page = 1;
      } else if (event.event === `${viewId}.next`) {
        filter.page += 1;
      } else if (event.event === `${viewId}.previous`) {
        filter.page = Math.max(1, filter.page - 1);
      } else return error('VALIDATION', 'Action unavailable.');
      const updated = await readView(viewId, current);
      if (event.event === `${viewId}.next` && !updated.zones.items.items.length) {
        filter.page -= 1;
        return error('VALIDATION', 'No more records.');
      }
      return changed(event.stateVersion, updated);
    },
  };
}

const catalogDetail = {
  viewId: 'catalog-detail',
  load(session) { return readView('catalog-detail', storedSession(session.id)); },
  async handleEvent(session, event) {
    const current = storedSession(session.id);
    if (!current) return error('UNAUTHENTICATED', 'Session expired.');
    const route = await navigation(current, event);
    if (route) return route;
    const flow = await newFlows.fromDetail(current, event);
    if (flow) return flow;
    if (event.event === 'record.back') return { ok: true,
      fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
      replayed: false, ops: [], navigate: current.selectedRecordKind };
    if (event.event === 'record.open-related') {
      const match = /^(guides|liquidations|collections)-(\d+)$/.exec(String(event.param ?? ''));
      if (!match || !Number.isSafeInteger(Number(match[2])) || Number(match[2]) <= 0)
        return error('VALIDATION', 'Invalid related record.');
      const previous = { kind: current.selectedRecordKind, id: current.selectedRecord,
        collection: current.selectedCollection, page: current.recordPage };
      if (match[1] === 'guides' || match[1] === 'liquidations') {
        current.selectedRecordKind = match[1];
        current.selectedRecord = Number(match[2]);
        current.recordPage = 1;
      } else current.selectedCollection = Number(match[2]);
      const target = match[1] === 'collections' ? 'collection-detail' : 'catalog-detail';
      try { await readView(target, current); }
      catch {
        current.selectedRecordKind = previous.kind;
        current.selectedRecord = previous.id;
        current.selectedCollection = previous.collection;
        current.recordPage = previous.page;
        return error('FORBIDDEN', 'Related record unavailable.');
      }
      return { ok: true, fromVersion: event.stateVersion,
        stateVersion: event.stateVersion + 1, replayed: false, ops: [], navigate: target };
    }
    if (event.event === 'inventory.movement-new' || event.event === 'inventory.movement-edit') {
      if (!current.roles.includes('admin') || current.selectedRecordKind !== 'inventory')
        return error('FORBIDDEN', 'Administrator access required.');
      const id = event.event === 'inventory.movement-edit' ? Number(event.param) : null;
      if (id !== null && (!Number.isSafeInteger(id) || id <= 0))
        return error('VALIDATION', 'Invalid movement.');
      current.selectedMovement = id;
      try { await readView('movement-form', current); }
      catch { current.selectedMovement = null; return error('FORBIDDEN', 'Movement unavailable.'); }
      return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
        replayed: false, ops: [], navigate: 'movement-form' };
    }
    if (event.event === 'record.next') current.recordPage += 1;
    else if (event.event === 'record.previous') current.recordPage = Math.max(1, current.recordPage - 1);
    else return error('VALIDATION', 'Action unavailable.');
    const updated = await readView('catalog-detail', current);
    if (event.event === 'record.next' && !updated.zones.items.items.length) {
      current.recordPage -= 1;
      return error('VALIDATION', 'No more entries.');
    }
    return changed(event.stateVersion, updated);
  },
};

const movementForm = {
  viewId: 'movement-form',
  load(session) { return readView('movement-form', storedSession(session.id)); },
  async handleEvent(session, event) {
    const current = storedSession(session.id);
    if (!current) return error('UNAUTHENTICATED', 'Session expired.');
    if (!current.roles.includes('admin') || current.selectedRecordKind !== 'inventory')
      return error('FORBIDDEN', 'Administrator access required.');
    const route = await navigation(current, event);
    if (route) return route;
    if (event.event === 'inventory.movement-cancel') return { ok: true,
      fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
      replayed: false, ops: [], navigate: 'catalog-detail' };
    if (event.event !== 'inventory.movement-save') return error('VALIDATION', 'Action unavailable.');
    const result = await api('events/inventory.movement-save', {
      eventId: event.eventId, view: 'movement-form', stateVersion: String(event.stateVersion),
      inputs: { ...event.payload, type: String(event.payload?.type ?? '').toUpperCase(),
        product: String(current.selectedRecord) },
      param: current.selectedMovement,
    }, current.accessToken);
    if (result.code === 'STATE_CONFLICT') return error('STATE_CONFLICT', result.message, 'refresh');
    if (result.code) return error('VALIDATION', result.message);
    current.selectedMovement = null;
    return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
      replayed: false, ops: [], navigate: 'catalog-detail' };
  },
};

const users = {
  viewId: 'users',
  load(session) { return readView('users', storedSession(session.id)); },
  async handleEvent(session, event) {
    const current = storedSession(session.id);
    if (!current) return error('UNAUTHENTICATED', 'Session expired.');
    if (!current.roles.includes('admin')) return error('FORBIDDEN', 'Administrator access required.');
    const route = await navigation(current, event);
    if (route) return route;
    if (event.event === 'user.new') {
      current.selectedUser = null;
      return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
        replayed: false, ops: [], navigate: 'user-form' };
    }
    if (event.event === 'user.select') {
      const id = Number(event.param);
      if (!Number.isSafeInteger(id) || id <= 0) return error('VALIDATION', 'Invalid user.');
      const result = await api('events/user.select', {
        eventId: 'eventId' in event ? event.eventId : randomUUID(), view: 'users', stateVersion: String(event.stateVersion),
        inputs: {}, param: id,
      }, current.accessToken);
      if (result.code) return error('FORBIDDEN', result.message);
      current.selectedUser = result.selectedId;
      current.userAgencyPage = 1;
      return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
        replayed: false, ops: [], navigate: 'user-detail' };
    }
    if (event.event === 'admin.export') {
      if (current.exportRequest?.expires > Date.now())
        return error('VALIDATION', 'An export is already starting.');
      current.exportRequest = { expires: Date.now() + 15_000 };
      return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
        replayed: false, ops: [], navigate: 'admin-export' };
    }
    if (event.event === 'users.search') {
      if (typeof event.payload.query !== 'string' || event.payload.query.length > 80)
        return error('VALIDATION', 'Invalid search.');
      current.userQuery = event.payload.query;
      current.userPage = 1;
    } else if (event.event === 'users.next') current.userPage += 1;
    else if (event.event === 'users.previous') current.userPage = Math.max(1, current.userPage - 1);
    else return error('VALIDATION', 'Action unavailable.');
    const updated = await readView('users', current);
    if (event.event === 'users.next' && !updated.zones.items.items.length) {
      current.userPage -= 1;
      return error('VALIDATION', 'No more users.');
    }
    return changed(event.stateVersion, updated);
  },
};

const userForm = {
  viewId: 'user-form',
  load(session) { return readView('user-form', storedSession(session.id)); },
  async handleEvent(session, event) {
    const current = storedSession(session.id);
    if (!current) return error('UNAUTHENTICATED', 'Session expired.');
    if (!current.roles.includes('admin')) return error('FORBIDDEN', 'Administrator access required.');
    const route = await navigation(current, event);
    if (route) return route;
    if (event.event === 'user.cancel') return { ok: true, fromVersion: event.stateVersion,
      stateVersion: event.stateVersion + 1, replayed: false, ops: [],
      navigate: current.selectedUser ? 'user-detail' : 'users' };
    if (event.event !== 'user.save') return error('VALIDATION', 'Action unavailable.');
    const result = await api('events/user.save', {
      eventId: event.eventId, view: 'user-form', stateVersion: String(event.stateVersion),
      inputs: event.payload, param: current.selectedUser,
    }, current.accessToken);
    if (result.code === 'STATE_CONFLICT') return error('STATE_CONFLICT', result.message, 'refresh');
    if (result.code) return error('VALIDATION', result.message);
    current.selectedUser = result.selectedId;
    current.userAgencyPage = 1;
    return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
      replayed: false, ops: [], navigate: 'user-detail' };
  },
};

const userDetail = {
  viewId: 'user-detail',
  load(session) { return readView('user-detail', storedSession(session.id)); },
  async handleEvent(session, event) {
    const current = storedSession(session.id);
    if (!current) return error('UNAUTHENTICATED', 'Session expired.');
    if (!current.roles.includes('admin')) return error('FORBIDDEN', 'Administrator access required.');
    const route = await navigation(current, event);
    if (route) return route;
    if (event.event === 'user.back' || event.event === 'user.edit') return {
      ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
      replayed: false, ops: [], navigate: event.event === 'user.back' ? 'users' : 'user-form',
    };
    if (event.event === 'user.next' || event.event === 'user.previous') {
      current.userAgencyPage = event.event === 'user.next' ? current.userAgencyPage + 1 :
        Math.max(1, current.userAgencyPage - 1);
      const updated = await readView('user-detail', current);
      if (event.event === 'user.next' && !updated.zones['access-rows'].items.length) {
        current.userAgencyPage -= 1;
        return error('VALIDATION', 'No more agencies.');
      }
      return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion,
        replayed: false, ops: Object.entries(updated.zones).map(([zoneId, state]) => ({ op: 'set', zoneId, state })) };
    }
    if (event.event !== 'user.toggle-status' && event.event !== 'user.agency')
      return error('VALIDATION', 'Action unavailable.');
    const agencyId = event.event === 'user.agency' ? Number(event.param) : current.selectedUser;
    if (!Number.isSafeInteger(agencyId) || agencyId <= 0)
      return error('VALIDATION', 'Invalid selection.');
    const result = await api(`events/${event.event}`, {
      eventId: event.eventId, view: 'user-detail', stateVersion: String(event.stateVersion),
      inputs: event.event === 'user.agency' ? { user_id: String(current.selectedUser) } : {},
      param: agencyId,
    }, current.accessToken);
    if (result.code === 'STATE_CONFLICT') return error('STATE_CONFLICT', result.message, 'refresh');
    if (result.code) return error('VALIDATION', result.message);
    const updated = await readView('user-detail', current);
    return changed(event.stateVersion, updated, event.event === 'user.agency' ?
      'Agency access updated.' : 'User status updated.');
  },
};

function readGuideRows(rows) {
  if (!Array.isArray(rows) || rows.length > 30) return null;
  const keys = new Set();
  const parsed = [];
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 5 || row.some((value) =>
      typeof value !== 'string' || value.length > 512) || !row[0] || keys.has(row[0])) return null;
    keys.add(row[0]);
    parsed.push({ id: row[0], product: row[1], qty: row[2], price: row[3], rate: row[4] });
  }
  return parsed;
}

const guideForm = {
  viewId: 'guide-form',
  load(session) { return readView('guide-form', storedSession(session.id)); },
  async handleEvent(session, event) {
    const current = storedSession(session.id);
    if (!current || !current.guideDraft) return error('UNAUTHENTICATED', 'Session expired.');
    const route = await navigation(current, event);
    if (route) return route;
    if (event.stateVersion !== current.guideDraftVersion)
      return error('STATE_CONFLICT', 'The guide draft changed. Reload the form.', 'refresh');
    const draft = current.guideDraft;
    if (event.event === 'guide.cancel') {
      current.guideDraft = null;
      current.guideDraftVersion = 0;
      return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
        replayed: false, ops: [], navigate: 'guides' };
    }
    if (event.event === 'guide.agency' || event.event === 'guide.add-line' ||
        event.event === 'guide.find-products' || event.event === 'guide.clear-products' ||
        event.event === 'guide.line-change' || event.event === 'guide.remove-line') {
      const rows = readGuideRows(event.payload.lines);
      if (!rows) return error('VALIDATION', 'Check the product lines.');
      const prior = new Map(draft.lines.map((line) => [line.id, line]));
      if (rows.length !== prior.size || rows.some((row) => !prior.has(row.id) ||
          (row.product !== '0' && !current.guideProducts.has(row.product))))
        return error('VALIDATION', 'Choose a product from the available lines.');
      for (const row of rows) {
        if (row.product !== prior.get(row.id)?.product && row.product !== '0')
          row.price = current.guideProducts.get(row.product)?.price ?? '';
      }
      if (rows.some((row) =>
        (row.qty !== '' && (!/^\d{1,6}$/.test(row.qty) || Number(row.qty) < 1)) ||
        (row.price !== '' && !/^\d{1,8}(?:\.\d{1,2})?$/.test(row.price)) ||
        (row.rate !== '' && (!/^\d{1,3}(?:\.\d{1,2})?$/.test(row.rate) || Number(row.rate) > 100))))
        return error('VALIDATION', 'Check the quantity, price, and percentage in every line.');
      if (event.event === 'guide.remove-line') {
        if (!prior.has(event.param)) return error('VALIDATION', 'Line unavailable.');
      }
      if (event.event === 'guide.agency' || event.event === 'guide.add-line' ||
          event.event === 'guide.find-products' || event.event === 'guide.clear-products') {
        const payload = event.payload;
        if (['number', 'date', 'agency', 'defaultrate', 'notes', 'productquery'].some((key) =>
          typeof payload[key] !== 'string' || payload[key].length > 512))
          return error('VALIDATION', 'Check the guide fields.');
        if (payload.number.length > 10 || payload.notes.length > 500 ||
            payload.productquery.length > 80 ||
            (payload.date !== '' && (!/^\d{4}-\d{2}-\d{2}$/.test(payload.date) ||
              Number.isNaN(Date.parse(payload.date)) ||
              new Date(payload.date).toISOString().slice(0, 10) !== payload.date)) ||
            (payload.agency !== '0' && !current.guideAgencies.has(payload.agency)) ||
            !current.guideRates.has(payload.defaultrate))
          return error('VALIDATION', 'Choose valid guide fields and an available agency.');
      }
      if (event.event === 'guide.add-line' && rows.length >= 30)
        return error('VALIDATION', 'A guide can have up to 30 product lines.');
      draft.lines = event.event === 'guide.remove-line' ? rows.filter((line) => line.id !== event.param) : rows;
      if (event.event === 'guide.agency' || event.event === 'guide.add-line' ||
          event.event === 'guide.find-products' || event.event === 'guide.clear-products') {
        const payload = event.payload;
        Object.assign(draft, { number: payload.number, date: payload.date,
          agency: payload.agency, defaultrate: payload.defaultrate,
          notes: payload.notes,
          productquery: event.event === 'guide.clear-products' ? '' : payload.productquery });
      }
      if (event.event === 'guide.agency' || event.event === 'guide.find-products' ||
          event.event === 'guide.clear-products') {
        let refreshed;
        try { refreshed = await readView('guide-form', current); }
        catch { return error('INTERNAL', 'Guide choices could not be refreshed.'); }
        current.guideDraftVersion += 1;
        return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
          replayed: false, ops: [
            { op: 'set', zoneId: 'productquery', state: { value: draft.productquery } },
            { op: 'set', zoneId: 'agency', state: refreshed.zones.agency },
            { op: 'set', zoneId: 'defaultrate', state: refreshed.zones.defaultrate },
            { op: 'set', zoneId: 'lines', state: { ...guideLinesZone(draft), options: guideProductOptions(current) } },
            { op: 'set', zoneId: 'total', state: { text: guideTotal(draft) } },
            { op: 'set', zoneId: 'catalog-note', state: refreshed.zones['catalog-note'] },
          ] };
      }
      if (event.event === 'guide.add-line') {
        draft.lines.push({ id: randomBytes(12).toString('hex'), product: '0', qty: '1', price: '',
          rate: /^r\d{1,5}$/.test(draft.defaultrate) && Number(draft.defaultrate.slice(1)) <= 10000
            ? String(Number(draft.defaultrate.slice(1)) / 100) : '20' });
      }
      current.guideDraftVersion += 1;
      return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
        replayed: false, ops: [
          { op: 'set', zoneId: 'lines', state: guideLinesZone(draft) },
          { op: 'set', zoneId: 'total', state: { text: guideTotal(draft) } },
        ] };
    }
    if (event.event !== 'guide.save') return error('VALIDATION', 'Action unavailable.');
    if (!readGuideRows(event.payload.lines)) return error('VALIDATION', 'Check every product line.');
    try {
      const result = await api('events/guide.save', {
        eventId: event.eventId, view: 'guide-form', stateVersion: String(event.stateVersion),
        inputs: event.payload,
      }, current.accessToken);
      if (result.code === 'EVENT_MISMATCH') return error('IDEMPOTENCY_MISMATCH', result.message);
      if (result.code) return error('VALIDATION', result.message);
      current.guideDraft = null;
      current.selectedRecordKind = 'guides';
      current.selectedRecord = result.selectedId;
      current.recordPage = 1;
      return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
        replayed: false, ops: [], navigate: 'catalog-detail' };
    } catch { return error('VALIDATION', 'Guide could not be created.'); }
  },
};

const newFlows = selectedFlowBindings({ api, storedSession, navigation, formatMoney: money, accountZones });

const baseViews = [login, dashboard, agencies, products, collections, agencyDetail, agencyForm,
  agencyConfirm, productDetail, productForm, productConfirm, collectionDetail, collectionPayment,
  catalogDetail, movementForm, users, userForm, userDetail, guideForm,
  ...['guides', 'liquidations', 'inventory'].map(catalogView), ...newFlows.views];

export const views = baseViews.flatMap((view) => {
  const adapter = {
  ...view,
  async handleEvent(session, event) {
    const language = /^nav\.language-(en|es)$/.exec(event.event)?.[1];
    if (language) {
      if (!view.public && !session?.userId)
        return error('UNAUTHENTICATED', 'Session expired.');
      const current = session?.id ? storedSession(session.id) : null;
      if (current) current.lang = language;
      return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
        replayed: false, ops: [], navigate: localizedView(view.viewId, language),
        setCookies: [languageCookie(language)] };
    }
    const result = await view.handleEvent(session, event);
    const current = session?.id ? storedSession(session.id) : null;
    if (!result.ok && current)
      return { ...result, message: localizeError(result.message, current.lang) };
    if (result.ok && current?.lang === 'es' && result.ops?.length)
      result.ops = result.ops.map((op) => op.state?.status === 'success' && op.state.text
        ? { ...op, state: { ...op.state, text: localizeError(op.state.text, 'es') } } : op);
    return result.ok && result.navigate && current?.lang === 'es'
      ? { ...result, navigate: localizedView(result.navigate, 'es') } : result;
  },
  };
  return [adapter, { ...adapter, viewId: `${view.viewId}-es` }];
});
