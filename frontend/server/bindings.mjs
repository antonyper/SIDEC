import { randomBytes, randomUUID } from 'node:crypto';

const sessions = new Map();
const sessionLifetimeMs = 8 * 60 * 60 * 1000;
const pageSize = 20;
const backendUrl = process.env.SIDEC_AEGIS_BACKEND_URL ?? 'http://sidec-backend:8000';
const currency = new Intl.NumberFormat(process.env.SIDEC_LOCALE ?? 'es-PE', {
  style: 'currency', currency: process.env.SIDEC_CURRENCY ?? 'PEN',
});
const number = new Intl.NumberFormat(process.env.SIDEC_LOCALE ?? 'es-PE');

function createSession(userId = null, role = null, accessToken = null) {
  const session = {
    id: randomUUID(), userId, roles: role ? [role.toLowerCase()] : [], accessToken,
    csrfToken: randomBytes(32).toString('base64url'),
    expiresAt: Date.now() + sessionLifetimeMs, selectedAgency: null,
    selectedCollection: null, query: '', page: 1,
    collectionQuery: '', collectionStatus: 'ALL', collectionSort: 'recent', collectionPage: 1,
    catalogFilters: Object.fromEntries(['products', 'guides', 'liquidations', 'inventory']
      .map((view) => [view, { query: '', page: 1 }])),
  };
  sessions.set(session.id, session);
  return session;
}

function cookie(session) {
  return `sidec_aegis=${session.id}; Path=/; Max-Age=${Math.floor(sessionLifetimeMs / 1000)}; HttpOnly; Secure; SameSite=Strict`;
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

export function resolveSession(cookieHeader) {
  const match = /(?:^|;\s*)sidec_aegis=([0-9a-f-]{36})(?:;|$)/i.exec(cookieHeader ?? '');
  return match ? storedSession(match[1]) : null;
}

export function startSession() {
  const session = createSession();
  return { session, setCookie: cookie(session) };
}

async function api(path, body, accessToken) {
  const headers = accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
  const response = await fetch(`${backendUrl}/aegis/v1/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? headers : { ...headers, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error('SIDEC view is unavailable');
  return result;
}

function version(value) {
  if (/^\d+$/.test(value)) return Number(value);
  return Number.parseInt(value.slice(0, 13), 16);
}

function money(cents) {
  return currency.format(cents / 100);
}

function zones(viewId, state, session = null) {
  if (viewId === 'dashboard') return {
    agencies: { text: number.format(state['dashboard.agencies']) },
    guides: { text: number.format(state['dashboard.guides']) },
    collections: { text: number.format(state['dashboard.collections']) },
    pending: { text: number.format(state['dashboard.pending']) },
    outstanding: { text: money(state['dashboard.outstanding']) },
  };
  if (viewId === 'collections') return {
    items: { items: state['collections.items'].map((item) => ({ key: item.id,
      text: `${item.guide} · ${item.agency} · ${item.status} · ${money(item.pending)} outstanding` })) },
    total: { text: number.format(state['collections.total']) },
    page: { text: String(state['collections.page']) },
    'pending-total': { text: money(state['collections.pendingTotal']) },
    status: { items: state['collections.statuses'].map((item) => ({ key: item.key.toLowerCase(), text: item.label })),
      value: session?.collectionStatus.toLowerCase() ?? 'all' },
    sort: { items: state['collections.sorts'].map((item) => ({ key: item.key, text: item.label })),
      value: session?.collectionSort ?? 'recent' },
  };
  if (viewId === 'agencies') return {
    items: { items: state['agencies.items'].map((item) => ({ key: item.id, text: item.label })) },
    total: { text: String(state['agencies.total']) },
    page: { text: String(state['agencies.page']) },
  };
  if (['products', 'guides', 'liquidations', 'inventory'].includes(viewId)) return {
    items: { items: state['catalog.items'].map((item) => ({ key: item.id, text: item.label })) },
    total: { text: number.format(state['catalog.total']) },
    page: { text: String(state['catalog.page']) },
  };
  if (viewId === 'agency-detail') return {
    name: { text: state['agency.name'] }, code: { text: state['agency.code'] },
    address: { text: state['agency.address'] }, status: { text: state['agency.status'] },
    collections: { items: state['agency.collections'].map((item) => ({ key: item.id, text: item.label })) },
  };
  return {
    agency: { text: state['collection.agency'] }, amount: { text: money(state['collection.amount']) },
    paid: { text: money(state['collection.paid']) }, pending: { text: money(state['collection.pending']) },
    status: { text: state['collection.status'] },
  };
}

async function readView(viewId, session) {
  const params = new URLSearchParams();
  if (viewId === 'agencies') {
    params.set('query', session.query);
    params.set('page', String(session.page));
    params.set('size', String(pageSize));
  } else if (viewId === 'collections') {
    params.set('query', session.collectionQuery);
    params.set('status', session.collectionStatus);
    params.set('sort', session.collectionSort);
    params.set('page', String(session.collectionPage));
    params.set('size', String(pageSize));
  } else if (['products', 'guides', 'liquidations', 'inventory'].includes(viewId)) {
    const filter = session.catalogFilters[viewId];
    params.set('query', filter.query);
    params.set('page', String(filter.page));
    params.set('size', String(pageSize));
  } else if (viewId === 'agency-detail') {
    if (!session.selectedAgency) throw new Error('No agency selected');
    params.set('agency_id', String(session.selectedAgency));
  } else if (viewId === 'collection-detail') {
    if (!session.selectedCollection) throw new Error('No collection selected');
    params.set('collection_id', String(session.selectedCollection));
  }
  const result = await api(`views/${viewId}?${params}`, undefined, session.accessToken);
  return { stateVersion: version(result.stateVersion), zones: zones(viewId, result.state, session) };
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

function navigation(session, event) {
  const target = { 'nav.dashboard': 'dashboard', 'nav.agencies': 'agencies',
    'nav.collections': 'collections', 'nav.products': 'products', 'nav.guides': 'guides',
    'nav.liquidations': 'liquidations', 'nav.inventory': 'inventory',
    'session.logout': 'login' }[event.event];
  if (!target) return null;
  const logout = event.event === 'session.logout';
  if (logout) sessions.delete(session.id);
  return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
    replayed: false, ops: [{ op: 'set', zoneId: 'result', state: { status: 'idle' } }],
    navigate: target, ...(logout ? { setCookies: [
      'sidec_aegis=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict',
    ] } : {}) };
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
      const rotated = createSession(String(result.userId), result.role, result.accessToken);
      sessions.delete(session.id);
      return { ok: true, fromVersion: event.stateVersion, stateVersion: 1, replayed: false,
        ops: [{ op: 'set', zoneId: 'result', state: { status: 'idle' } }],
        navigate: 'dashboard', setCookies: [cookie(rotated)] };
    } catch {
      return error('VALIDATION', 'Sign in failed. Check your credentials.');
    }
  },
};

const dashboard = {
  viewId: 'dashboard',
  load(session) { return readView('dashboard', storedSession(session.id)); },
  async handleEvent(session, event) {
    const current = storedSession(session.id);
    if (!current) return error('UNAUTHENTICATED', 'Session expired.');
    return navigation(current, event) ?? error('VALIDATION', 'Action unavailable.');
  },
};

const agencies = {
  viewId: 'agencies',
  load(session) { return readView('agencies', storedSession(session.id)); },
  async handleEvent(session, event) {
    const current = storedSession(session.id);
    if (!current) return error('UNAUTHENTICATED', 'Session expired.');
    const route = navigation(current, event);
    if (route) return route;
    if (event.event === 'agency.select') {
      const selectedId = Number(event.param);
      if (!Number.isSafeInteger(selectedId) || selectedId <= 0) return error('VALIDATION', 'Invalid agency.');
      const result = await api('events/agency.select', {
        eventId: event.eventId, view: 'agencies', stateVersion: String(event.stateVersion),
        inputs: {}, param: selectedId,
      }, current.accessToken);
      if (result.code) return error('FORBIDDEN', result.message);
      current.selectedAgency = result.selectedId;
      return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
        replayed: false, ops: [{ op: 'set', zoneId: 'result', state: { status: 'idle' } }], navigate: 'agency-detail' };
    }
    if (event.event === 'agencies.search') {
      if (typeof event.payload.query !== 'string' || event.payload.query.length > 80) return error('VALIDATION', 'Invalid search.');
      current.query = event.payload.query;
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

const collections = {
  viewId: 'collections',
  load(session) { return readView('collections', storedSession(session.id)); },
  async handleEvent(session, event) {
    const current = storedSession(session.id);
    if (!current) return error('UNAUTHENTICATED', 'Session expired.');
    const route = navigation(current, event);
    if (route) return route;
    if (event.event === 'collection.open') {
      const selectedId = Number(event.param);
      if (!Number.isSafeInteger(selectedId) || selectedId <= 0) return error('VALIDATION', 'Invalid collection.');
      const result = await api('events/collection.open', {
        eventId: event.eventId, view: 'collections', stateVersion: String(event.stateVersion),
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
    const route = navigation(current, event);
    if (route) return route;
    if (event.event !== 'collection.select') return error('VALIDATION', 'Action unavailable.');
    const selectedId = Number(event.param);
    if (!Number.isSafeInteger(selectedId) || selectedId <= 0) return error('VALIDATION', 'Invalid collection.');
    const result = await api('events/collection.select', {
      eventId: event.eventId, view: 'agency-detail', stateVersion: String(event.stateVersion),
      inputs: {}, param: selectedId,
    }, current.accessToken);
    if (result.code) return error('FORBIDDEN', result.message);
    current.selectedCollection = result.selectedId;
    return { ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1,
      replayed: false, ops: [{ op: 'set', zoneId: 'result', state: { status: 'idle' } }], navigate: 'collection-detail' };
  },
};

const collectionDetail = {
  viewId: 'collection-detail',
  load(session) { return readView('collection-detail', storedSession(session.id)); },
  async handleEvent(session, event) {
    const current = storedSession(session.id);
    if (!current) return error('UNAUTHENTICATED', 'Session expired.');
    const route = navigation(current, event);
    if (route) return route;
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

function catalogView(viewId) {
  return {
    viewId,
    load(session) { return readView(viewId, storedSession(session.id)); },
    async handleEvent(session, event) {
      const current = storedSession(session.id);
      if (!current) return error('UNAUTHENTICATED', 'Session expired.');
      const route = navigation(current, event);
      if (route) return route;
      const filter = current.catalogFilters[viewId];
      if (event.event === `${viewId}.search`) {
        if (typeof event.payload.query !== 'string' || event.payload.query.length > 80)
          return error('VALIDATION', 'Invalid search.');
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

export const views = [login, dashboard, agencies, collections, agencyDetail, collectionDetail,
  ...['products', 'guides', 'liquidations', 'inventory'].map(catalogView)];
