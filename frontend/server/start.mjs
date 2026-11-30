import { randomBytes } from 'node:crypto';
import { createServer, request } from 'node:http';
import { startHost } from '@aegis/gateway';
import { sessionStore } from './bindings.mjs';
import { languageOf, localizedView } from './language.mjs';

const publicPort = Number(process.env.PORT ?? 3000);
const internalPort = Number(process.env.AEGIS_INTERNAL_PORT ?? 3001);
if (!process.env.AEGIS_VIEW_KEYS) {
  if (process.env.AEGIS_ENV === 'production')
    throw new Error('AEGIS_VIEW_KEYS must be provisioned from a stable production secret');
  process.env.AEGIS_VIEW_KEYS = `local:${randomBytes(32).toString('base64')}`;
}

const aegis = await startHost('aegis.config.json', internalPort);
const purgeTimer = setInterval(() => {
  void sessionStore.purgeExpired().catch(() => {
    process.stderr.write('SIDEC session purge unavailable; retrying at the next interval\n');
  });
}, 60 * 60 * 1000);
purgeTimer.unref();
const proxy = createServer((incoming, outgoing) => {
  const path = incoming.url ?? '/';
  if (path === '/login' || path.startsWith('/login?')) {
    outgoing.writeHead(302, { Location: `/dom/${localizedView('login', languageOf(incoming.headers.cookie))}${path.slice('/login'.length)}`, 'Cache-Control': 'no-store' }).end();
    return;
  }

  const [pathname, query] = path.split('?', 2);
  const match = /^\/dom\/([a-z][a-z-]*)$/.exec(pathname);
  if (match && !match[1].endsWith('-es') && languageOf(incoming.headers.cookie) === 'es') {
    outgoing.writeHead(302, { Location: `/dom/${match[1]}-es${query === undefined ? '' : `?${query}`}`, 'Cache-Control': 'no-store' }).end();
    return;
  }

  const isApi = path === '/api' || path.startsWith('/api/');
  if (isApi) {
    outgoing.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }).end('Not Found');
    return;
  }
  const target = new URL(`http://127.0.0.1:${internalPort}`);
  const upstream = request(target, {
    method: incoming.method,
    path,
    headers: incoming.headers,
  }, (response) => {
    outgoing.writeHead(response.statusCode ?? 502, response.headers);
    response.pipe(outgoing);
  });
  upstream.on('error', () => {
    if (!outgoing.headersSent) outgoing.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
    outgoing.end('Upstream unavailable');
  });
  incoming.pipe(upstream);
});

proxy.listen(publicPort, '0.0.0.0', () => {
  process.stdout.write(`SIDEC Aegis frontend listening on :${publicPort}\n`);
});

async function shutdown() {
  clearInterval(purgeTimer);
  await aegis.shutdown();
  await new Promise((resolve) => proxy.close(resolve));
}

process.once('SIGINT', () => void shutdown());
process.once('SIGTERM', () => void shutdown());
