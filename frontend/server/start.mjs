import { randomBytes } from 'node:crypto';
import { createServer, request } from 'node:http';
import { startHost } from '@aegis/gateway';

const publicPort = Number(process.env.PORT ?? 3000);
const internalPort = Number(process.env.AEGIS_INTERNAL_PORT ?? 3001);
if (!process.env.AEGIS_VIEW_KEYS) {
  process.env.AEGIS_VIEW_KEYS = `local:${randomBytes(32).toString('base64')}`;
}

const aegis = await startHost('aegis.config.json', internalPort);
const proxy = createServer((incoming, outgoing) => {
  const path = incoming.url ?? '/';
  if (path === '/login' || path.startsWith('/login?')) {
    outgoing.writeHead(302, { Location: `/dom/login${path.slice('/login'.length)}`, 'Cache-Control': 'no-store' }).end();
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
  proxy.close();
  await aegis.close();
}

process.once('SIGINT', () => void shutdown());
process.once('SIGTERM', () => void shutdown());
