import http from 'k6/http';
import exec from 'k6/execution';
import { sleep } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';
import { pathFor, requestsFor } from './replay-plan.js';

export const options = {
  stages: [{ duration: '2m', target: 20 }, { duration: '5m', target: 20 }, { duration: '2m', target: 0 }],
  thresholds: {},
  summaryTrendStats: ['count', 'min', 'med', 'p(50)', 'p(95)', 'p(99)', 'max'],
  systemTags: ['method', 'status', 'expected_response', 'scenario', 'name'],
};

const latency = new Trend('sidec_flow_request_duration', true);
const errors = new Rate('sidec_flow_request_errors');
const throughput = new Counter('sidec_flow_requests');
const protocolErrors = new Counter('sidec_replay_protocol_errors');

function requestHeaders(request, session, path) {
  const headers = {};
  for (const { name, value } of request.headers) {
    if (/^(authorization|proxy-authorization|cookie|set-cookie|x-luxel-view-key)$/i.test(name)) continue;
    if (/^x-(luxel-csrf|csrf-token)$/i.test(name)) continue;
    if (/^referer$/i.test(name)) headers[name] = session.origin + pathFor(value, session.ids);
    else if (/^next-url$/i.test(name)) headers[name] = pathFor(value, session.ids);
    else if (/^next-router-state-tree$/i.test(name)) {
      const decoded = decodeURIComponent(value);
      // Next router trees identify dynamic segments by ["id", "<value>", "d"].
      const id = path.includes('/liquidaciones/') ? session.ids.liquidation : session.ids.guide;
      headers[name] = encodeURIComponent(decoded.replace(/("id","?)(\d+)("?,"d")/g,
        (_, before, old, after) => before + (id[old] ?? old) + after));
    } else headers[name] = value === '${ORIGIN}' ? session.origin : value;
  }
  if (session.token && path.startsWith('/api/') && request.phase !== 'auth') headers.Authorization = 'Bearer ' + session.token;
  if (session.framework === 'luxel' && path.startsWith('/_luxel/')) {
    headers.Origin = session.origin;
    headers['Sec-Fetch-Site'] = 'same-origin';
    if (request.method === 'POST') {
      if (!session.csrf) throw new Error('Luxel view did not provide CSRF metadata');
      headers['X-CSRF-Token'] = session.csrf;
    }
  }
  return headers;
}

function bodyFor(request, session, sequence) {
  if (!request.body) return null;
  const login = request.phase === 'auth';
  const substitutions = {
    '${SIDEC_TESTER_USER}': login ? __ENV.SIDEC_TESTER_USER : undefined,
    '${SIDEC_TESTER_PASSWORD}': login ? __ENV.SIDEC_TESTER_PASSWORD : undefined,
    '${EVENT_ID}': session.nonce + '-' + sequence,
    '${STATE_VERSION}': session.stateVersion,
  };
  const replacement = (name, value) => {
    if (typeof value === 'string' && Object.hasOwn(substitutions, value)) {
      const resolved = substitutions[value];
      if (resolved === undefined) throw new Error('Replay request is missing a required live binding');
      return resolved;
    }
    if (value === session.flow.tag) return session.tag;
    if (value === session.flow.number) return session.number;
    if (name === 'detalle_guia_id') {
      return session.ids.lines[value] === undefined ? value : typeof value === 'number' ? Number(session.ids.lines[value]) : session.ids.lines[value];
    }
    if (name === 'guia_id') {
      return session.ids.guide[value] === undefined ? value : typeof value === 'number' ? Number(session.ids.guide[value]) : session.ids.guide[value];
    }
    if (name === 'fecha' || name === 'date') return new Date(Date.now() - 5 * 60 * 60000).toISOString().slice(0, 10);
    return value;
  };
  if (request.body.mimeType === 'application/json') {
    return JSON.stringify(JSON.parse(request.body.text, replacement));
  }
  if (request.body.mimeType === 'application/x-www-form-urlencoded') {
    return request.body.params.map(({ name, value }) =>
      encodeURIComponent(name) + '=' + encodeURIComponent(replacement(name, value))).join('&');
  }
  throw new Error('Unsupported replay request encoding');
}

function header(response, name) {
  const key = Object.keys(response.headers).find(key => key.toLowerCase() === name);
  return key ? response.headers[key] : undefined;
}

function bind(response, request, session) {
  if (session.framework === 'next' && request.path === '/api/auth/login' && request.method === 'POST') {
    session.token = response.json('access_token');
    if (!session.token) throw new Error('Next login failed');
  }
  if (session.framework === 'luxel') {
    session.csrf = header(response, 'x-luxel-csrf') || session.csrf;
    if (request.path.startsWith('/_luxel/view/') || request.path === '/_luxel/event') {
      try {
        const state = response.json('stateVersion');
        if (state !== undefined) session.stateVersion = state;
      } catch {}
    }
  }
  const binding = request.binding;
  if (!binding) return;
  let values;
  if (binding.from === 'json') {
    const fresh = response.json();
    if (!Number.isSafeInteger(fresh.id)) throw new Error('The REST response is missing its record ID');
    session.ids[binding.kind][binding.id] = String(fresh.id);
    values = binding.lines?.map((_, index) => fresh.detalles[index]?.id);
  } else if (binding.from === 'location') {
    const location = header(response, 'location');
    const id = /\/(\d+)$/.exec(location ?? '')?.[1];
    if (id) session.ids[binding.kind][binding.id] = id;
    else throw new Error('Astro did not return an object redirect');
  } else if (binding.from === 'form') {
    values = response.html().find('input[name=detalle_guia_id]').toArray().map(input => input.attr('value')).filter(Boolean);
  }
  for (const [index, id] of (binding.lines ?? []).entries()) {
    if (!values?.[index]) throw new Error('Missing guide line ID in replay response');
    session.ids.lines[id] = String(values[index]);
  }
}

function target(framework) {
  const defaults = {
    luxel: 'https://sidec.tyc-iasolutions.com', next: 'https://sidecnext.tyc-iasolutions.com', astro: 'https://sidecastro.tyc-iasolutions.com',
  };
  const origin = (__ENV['SIDEC_URL_' + framework.toUpperCase()] || defaults[framework]).replace(/\/$/, '');
  if (!/^https?:\/\/(?:\[[\da-f:]+\]|[a-z\d.-]+)(?::\d+)?$/i.test(origin)) throw new Error('Invalid frontend origin');
  return origin;
}

export function driver(framework, plan) {
  if (!__ENV.SIDEC_TESTER_USER || !__ENV.SIDEC_TESTER_PASSWORD) throw new Error('Set SIDEC_TESTER_USER and SIDEC_TESTER_PASSWORD');
  requestsFor(plan, framework);
  const origin = target(framework);
  return () => {
    for (const flow of plan.flows) {
      const iteration = exec.scenario.iterationInTest;
      const nonce = Date.now().toString(36) + '-' + exec.vu.idInTest + '-' + iteration + '-' + flow.id;
      const session = {
        framework, origin, flow, nonce, tag: 'cmp-' + nonce,
        number: 'G' + (100000000 + Math.floor(Math.random() * 900000000)),
        ids: { guide: {}, liquidation: {}, collection: {}, lines: {} },
      };
      const jar = new http.CookieJar();
      try {
        for (const [sequence, request] of flow.requests.entries()) {
          const path = pathFor(request.path, session.ids);
          const expected = request.status || { min: 200, max: 399 };
          const response = http.request(request.method, origin + path, bodyFor(request, session, sequence), {
            redirects: 0, jar, headers: requestHeaders(request, session, path),
            tags: { flow: flow.id, phase: request.phase, name: request.method + ' ' + request.path.split('?')[0] },
            responseCallback: http.expectedStatuses(expected),
          });
          const matched = request.status ? response.status === request.status : response.status >= 200 && response.status < 400;
          if (request.phase === 'flow') {
            latency.add(response.timings.duration);
            errors.add(!matched);
            throughput.add(1);
          }
          if (matched) bind(response, request, session);
          else if (request.phase !== 'flow' || request.binding) throw new Error('Replay request failed its status contract');
        }
      } catch {
        // Exceptions may contain response data. Publish only the protocol error count.
        protocolErrors.add(1);
      }
    }
    sleep(1);
  };
}

export function handleSummary(data) {
  const safe = { metrics: data.metrics, state: { testRunDurationMs: data.state.testRunDurationMs } };
  return { [__ENV.SIDEC_K6_SUMMARY]: JSON.stringify(safe, null, 2) + '\n' };
}
