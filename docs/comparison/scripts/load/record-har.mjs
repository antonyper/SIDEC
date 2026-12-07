import { resolve } from 'node:path';
import { browser, cli, credentials, failure, frontend, isMain, json, options } from '../common.mjs';
import { context, entries, routes } from '../flows/ui.mjs';

export const loadFlows = ['S1', 'S2', 'S5'];
const sensitive = /^(?:authorization|proxy-authorization|cookie|set-cookie|x-csrf-token|x-luxel-csrf|x-luxel-view-key)$/i;
const requestHeaders = /^(?:accept|content-type|origin|referer|rsc|next-url|next-router-state-tree|next-router-prefetch|next-router-segment-prefetch|sec-fetch-site|sec-fetch-mode|sec-fetch-dest)$/i;
const responseHeaders = /^(?:content-type|content-encoding|cf-ray|cf-cache-status|location)$/i;
const bodyFields = /^(?:username|password|next|view|viewId|event|eventId|stateVersion|payload|param|intent|number|numero_guia|numero|fecha|date|agencia_id|agencia|agency|observacion|notes|notas|defaultrate|productquery|lines|detalles|detalle_guia_id|producto_id|producto|product|cantidad|qty|quantity|precio|price|porcentaje_cobro|rate|tasa|estado|guia_id|pago_a_cuenta|cantidad_devuelta|devuelta|devoluciones|precio_a_liquidar|precioLiquidar|precioAnterior|productoAnterior|tasaAnterior|precioAplicado|detalle|precios|tasas|busqueda|filtro|id|v\d+|[a-z_]+\[\d+\])$/;
const safeValues = /^(?:cmp-[a-f0-9-]+|[\p{L}\p{N}_ ./%:-]{0,160})$/u;

function scrubPayload(value, auth, credentialValues) {
  if (Array.isArray(value)) return value.map(child => scrubPayload(child, auth, credentialValues));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([name, child]) => {
      if (!bodyFields.test(name)) throw new Error('Unrecognized request body field');
      if (name === 'username') return [name, '${SIDEC_TESTER_USER}'];
      if (name === 'password') return [name, '${SIDEC_TESTER_PASSWORD}'];
      if (name === 'eventId') return [name, '${EVENT_ID}'];
      if (name === 'stateVersion') return [name, '${STATE_VERSION}'];
      return [name, scrubPayload(child, auth, credentialValues)];
    }));
  }
  if (typeof value === 'string') {
    if (auth && value === credentialValues.username) return '${SIDEC_TESTER_USER}';
    if (auth && value === credentialValues.password) return '${SIDEC_TESTER_PASSWORD}';
    if (!safeValues.test(value) || /(?:eyJ|Bearer\s|^\w{35,}$)/i.test(value)) throw new Error('Unrecognized request body value');
    return value;
  }
  return value;
}

export function postData(request, auth, creds) {
  const text = request.postData();
  if (text === null) return;
  const type = (request.headers()['content-type'] || '').split(';')[0];
  if (type === 'application/json') {
    const parsed = JSON.parse(text);
    return { mimeType: type, text: JSON.stringify(scrubPayload(parsed, auth, creds)) };
  }
  if (type === 'application/x-www-form-urlencoded') {
    const params = [...new URLSearchParams(text)].map(([name, value]) => {
      const safe = scrubPayload({ [name]: value }, auth, creds);
      return { name, value: safe[name] };
    });
    return { mimeType: type, params };
  }
  throw new Error('Unsupported request body encoding');
}

function originPath(url, origin) {
  const value = new URL(url, origin);
  if (value.origin !== origin || value.username || value.password) return undefined;
  for (const [key, parameter] of value.searchParams) {
    if (!/^(?:q|estado|page|guia_id|next|_rsc|sort|_action|_astroAction)$/.test(key) || !safeValues.test(parameter) || /(?:eyJ|Bearer\s)/i.test(parameter)) {
      throw new Error('Unrecognized request query');
    }
  }
  return value.pathname + value.search;
}

function safeHeader(name, value, origin, response) {
  if (sensitive.test(name)) return { name, value: '[redacted]' };
  if (!(response ? responseHeaders : requestHeaders).test(name)) return undefined;
  if (/^(location|referer|next-url)$/i.test(name)) {
    const path = originPath(value, origin);
    return path ? { name, value: path } : undefined;
  }
  if (/^origin$/i.test(name)) return value === origin ? { name, value: '${ORIGIN}' } : undefined;
  if (/^next-router-state-tree$/i.test(name)) {
    // Next serializes the segment tree as JSON. Refuse unexpected values before saving it.
    const decoded = decodeURIComponent(value);
    if (!/^[\w\s\[\]{}":?=&%./,+\-\\]+$/.test(decoded) || /eyJ|Bearer/i.test(decoded)) throw new Error('Unrecognized router state');
  }
  if (/\r|\n|Bearer\s|eyJ[A-Za-z0-9_]+\./i.test(value)) throw new Error('Unrecognized request header value');
  return { name, value };
}

function capture(page, ctx) {
  const requests = [];
  let phase = 'auth';
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.origin === ctx.origin) requests.push({ request, phase, startedDateTime: new Date().toISOString() });
  });
  return { requests, phase: name => { phase = name; } };
}

async function binding(request, response, path, framework) {
  if (!response?.ok() && !(response?.status() >= 300 && response?.status() < 400)) return;
  const location = response.headers().location;
  if (framework === 'astro' && request.method() === 'POST') {
    const match = /\/(guias|liquidaciones)\/(\d+)$/.exec(location ?? '');
    if (!match) return;
    const kind = match[1] === 'guias' ? 'guide' : 'liquidation';
    return { kind, id: match[2], from: 'location' };
  }
  if (framework === 'astro' && (/\/guias\/\d+\/editar\b/.test(path) || /^\/liquidaciones\/nueva\?/.test(path))) {
    const html = await response.text();
    const lines = [...html.matchAll(/<input\b[^>]*\bname="detalle_guia_id"[^>]*\bvalue="(\d+)"[^>]*>/g)].map(match => match[1]);
    if (lines.length) return { kind: 'lines', lines: [...new Set(lines)], from: 'form' };
  }
  const method = request.method();
  if (framework === 'next' && ((method === 'POST' && /^\/api\/(guias|liquidaciones)$/.test(path)) ||
      (method === 'PUT' && /^\/api\/guias\/\d+$/.test(path)) ||
      (method === 'GET' && /^\/api\/cobranzas\/liquidacion\/\d+$/.test(path)))) {
    const data = await response.json();
    const kind = path.includes('/guias') ? 'guide' : path.includes('/cobranzas') ? 'collection' : 'liquidation';
    if (Number.isSafeInteger(data.id)) return {
      kind, id: String(data.id), from: 'json',
      lines: kind === 'guide' && Array.isArray(data.detalles) ? data.detalles.map(line => String(line.id)) : undefined,
    };
  }
}

async function entryOf(record, ctx, creds) {
  const { request, phase, startedDateTime } = record;
  const url = originPath(request.url(), ctx.origin);
  const response = await request.response();
  let sizes;
  try { sizes = response ? await request.sizes() : undefined; } catch {}
  const timing = request.timing();
  const time = Math.max(0, timing.responseEnd);
  const requestStarted = Math.max(0, timing.requestStart);
  const responseStarted = Math.max(requestStarted, timing.responseStart);
  const timings = { blocked: requestStarted, send: 0, wait: responseStarted - requestStarted, receive: Math.max(0, time - responseStarted) };
  const status = response?.status() ?? 0;
  const mapHeaders = (headers, incoming) => headers.flatMap(({ name, value }) => safeHeader(name, value, ctx.origin, incoming) ?? []);
  const headers = mapHeaders(await request.headersArray(), false);
  const incoming = response ? mapHeaders(await response.headersArray(), true) : [];
  const isAuth = phase === 'auth';
  const post = postData(request, isAuth, creds);
  const redirect = incoming.find(header => header.name.toLowerCase() === 'location')?.value ?? '';
  const query = [...new URL(url, ctx.origin).searchParams].map(([name, value]) => ({ name, value }));
  return {
    startedDateTime, time, _phase: phase, _binding: await binding(request, response, url, ctx.framework),
    request: { method: request.method(), url: ctx.origin + url, httpVersion: '',
      headers, queryString: query, cookies: [], headersSize: sizes?.requestHeadersSize ?? -1, bodySize: sizes?.requestBodySize ?? -1, postData: post },
    response: { status, statusText: '', httpVersion: '', headers: incoming, cookies: [],
      content: { size: sizes?.responseBodySize ?? 0, mimeType: response?.headers()['content-type'] ?? '' },
      redirectURL: redirect, headersSize: sizes?.responseHeadersSize ?? -1, bodySize: sizes?.responseBodySize ?? -1 },
    cache: {}, timings,
    _resourceType: request.resourceType(),
  };
}

export async function recordHar(cfg) {
  const creds = credentials();
  const chrome = await browser();
  const results = [];
  try {
    for (const framework of cfg.frameworks) {
      const app = await frontend(framework);
      for (const id of loadFlows.filter(flow => cfg.flows.includes(flow))) {
        const ctx = context(framework);
        const session = await chrome.newContext();
        const page = await session.newPage();
        page.setDefaultTimeout(15000);
        const captured = capture(page, ctx);
        const stem = framework + '-' + id;
        let result;
        try {
          if (framework === 'luxel') await app.flows[id](page, ctx);
          await app.login(page, ctx);
          captured.phase('fixture');
          await app.prepare(page, ctx, id);
          captured.phase('flow');
          const key = entries[id];
          await page.goto(ctx.origin + (id === 'S2' ? ctx.guide.path : routes[framework][key]));
          ctx.entry = key;
          await app.flows[id](page, ctx);
          // Let asset requests triggered by the final UI action settle before taking the snapshot.
          await page.waitForLoadState('networkidle');
          const logEntries = await Promise.all(captured.requests.map(record => entryOf(record, ctx, creds)));
          safeHar(logEntries);
          await json(resolve(cfg.out, 'load', stem + '.har'), {
            log: { version: '1.2', creator: { name: 'SIDEC Playwright network capture', version: '1' }, entries: logEntries },
            _run: { framework, flow: id, tag: ctx.tag, number: ctx.guideNumber, origin: ctx.origin, browser: chrome.version() },
          });
          result = { status: 'ok', requests: logEntries.length };
        } catch (error) {
          result = failure(error, ctx.step);
        } finally {
          await session.close();
        }
        results.push({ framework, flow: id, ...result });
      }
    }
  } finally {
    await chrome.close();
    await json(resolve(cfg.out, 'load', 'record-status.json'), results);
  }
  return results;
}

function safeHar(entries) {
  // Request and response cookies are absent by construction. Inspect nested header lists as a final invariant.
  for (const { request, response } of entries) {
    for (const { name, value } of [...request.headers, ...response.headers]) {
      if (sensitive.test(name) && value !== '[redacted]') throw new Error('Unsafe HAR header');
    }
  }
}

if (isMain(import.meta.url)) cli(async () => {
  const results = await recordHar(options());
  process.exitCode = results.some(row => row.status === 'failed') ? 1 : 0;
});
