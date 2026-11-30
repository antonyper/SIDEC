// aegis dev: build, serve with aegis-host, rebuild on save and reload the page.
//
// The production path is untouched: aegis-host serves the build on an internal port, and a
// small proxy in front of it adds ONE dev-only script to HTML pages (and its hash to the
// page's CSP), which listens for "reload" on a server-sent event stream. No hot module
// replacement (Sprint 9). A failed build keeps the last good one serving and prints the
// diagnostics.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, watch } from 'node:fs';
import { createServer, request } from 'node:http';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { buildProject, formatText, writeBuild } from '@aegis/compiler';
import { startHost } from '@aegis/gateway';
export const DEV_SCRIPT = `(()=>{const s=new EventSource('/_aegis/dev/events');s.onmessage=e=>{if(e.data==='reload')location.reload()}})();\n`;
const DEV_HASH = `sha256-${createHash('sha256').update(DEV_SCRIPT).digest('base64')}`;
const OWNED = ['aegis.config.json', 'manifests', 'pages', 'assets', '.aegis'];
export async function startDev(options) {
    const root = resolve(options.root);
    const log = options.log ?? ((line) => process.stdout.write(`${line}\n`));
    if (!process.env['AEGIS_VIEW_KEYS']) {
        // Dev only: an ephemeral key, so `aegis dev` runs without setup. Never used by aegis-host itself.
        process.env['AEGIS_VIEW_KEYS'] = `dev:${randomBytes(32).toString('base64')}`;
        log('aegis dev: AEGIS_VIEW_KEYS not set; using an ephemeral key for this session');
    }
    let host = null;
    let configPath = '';
    let inputs = [];
    const clients = new Set();
    let waiters = [];
    const rebuild = async () => {
        const started = Date.now();
        const result = await buildProject({ root });
        if (result.diagnostics.length)
            log(formatText(result.diagnostics, root));
        if (!result.ok) {
            log(`aegis dev: build failed; still serving the last good build`);
            return false;
        }
        writeBuild(result);
        inputs = result.inputs;
        configPath = join(result.outDir, 'aegis.config.json');
        const previous = host;
        host = null;
        await previous?.close();
        host = await startHost(configPath, 0);
        log(`aegis dev: built in ${Date.now() - started} ms`);
        for (const client of clients)
            client.write('data: reload\n\n');
        return true;
    };
    /* ── watch ─────────────────────────────────────────────────────── */
    let timer = null;
    let running = Promise.resolve();
    const schedule = () => {
        if (timer)
            clearTimeout(timer);
        timer = setTimeout(() => {
            running = running.then(async () => {
                const ok = await rebuild();
                const done = waiters;
                waiters = [];
                for (const w of done)
                    w(ok);
            });
        }, 80);
    };
    const isOutput = (file) => OWNED.some((o) => file === o || file.startsWith(`${o}/`));
    const watchers = [];
    const watchInputs = () => {
        for (const w of watchers.splice(0))
            w.close();
        watchers.push(watch(root, { recursive: true }, (_event, name) => {
            const file = String(name ?? '').split(sep).join('/');
            if (!file || isOutput(file) || file.includes('node_modules'))
                return;
            if (file === 'aegis.config.ts' || file.startsWith('src/') || file.startsWith('server/'))
                schedule();
        }));
        // Inputs outside the project (shared stylesheets): watch each file's directory.
        for (const dir of new Set(inputs.filter((f) => f.startsWith('..')).map((f) => dirname(resolve(root, f))))) {
            if (existsSync(dir)) {
                watchers.push(watch(dir, (_event, name) => {
                    if (name && inputs.includes(relative(root, join(dir, String(name))).split(sep).join('/')))
                        schedule();
                }));
            }
        }
    };
    /* ── proxy ─────────────────────────────────────────────────────── */
    const proxy = createServer((req, res) => {
        const path = (req.url ?? '/').split('?')[0];
        if (path === '/_aegis/dev/reload.js') {
            res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }).end(DEV_SCRIPT);
            return;
        }
        if (path === '/_aegis/dev/events') {
            res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
            res.write(': aegis dev\n\n');
            clients.add(res);
            req.on('close', () => clients.delete(res));
            return;
        }
        if (!host) {
            res.writeHead(503, { 'Content-Type': 'text/plain' }).end('aegis dev: no build yet');
            return;
        }
        const page = !String(path).startsWith('/_aegis/');
        const upstream = request({ host: '127.0.0.1', port: host.port, method: req.method, path: req.url, headers: { ...req.headers, ...(page ? { 'accept-encoding': 'identity' } : {}) } }, (answer) => {
            const type = String(answer.headers['content-type'] ?? '');
            if (!page || !type.startsWith('text/html')) {
                res.writeHead(answer.statusCode ?? 502, answer.headers);
                answer.pipe(res);
                return;
            }
            const chunks = [];
            answer.on('data', (c) => chunks.push(c));
            answer.on('end', () => {
                const html = Buffer.concat(chunks)
                    .toString('utf8')
                    .replace('</body>', `<script src="/_aegis/dev/reload.js" integrity="${DEV_HASH}"></script></body>`);
                const headers = { ...answer.headers };
                delete headers['content-length'];
                // Sprint 8: the host streams filled pages (chunked); the dev server sends the whole page.
                delete headers['transfer-encoding'];
                delete headers['etag'];
                const csp = headers['content-security-policy'];
                if (typeof csp === 'string')
                    headers['content-security-policy'] = csp.replace(/script-src ([^;]*)/, `script-src $1 '${DEV_HASH}'`);
                headers['cache-control'] = 'no-store';
                res.writeHead(answer.statusCode ?? 200, { ...headers, 'content-length': String(Buffer.byteLength(html)) });
                res.end(html);
            });
        });
        upstream.on('error', () => {
            if (!res.headersSent)
                res.writeHead(502, { 'Content-Type': 'text/plain' });
            res.end('aegis dev: host unavailable');
        });
        req.pipe(upstream);
    });
    const first = await rebuild();
    watchInputs();
    await new Promise((done) => proxy.listen(options.port, done));
    const address = proxy.address();
    const port = typeof address === 'object' && address ? address.port : options.port;
    log(`aegis dev: ${first ? 'serving' : 'waiting for a valid build'} on http://localhost:${port}`);
    return {
        port,
        nextBuild: () => new Promise((done) => waiters.push(done)),
        async close() {
            for (const w of watchers)
                w.close();
            for (const c of clients)
                c.end();
            if (timer)
                clearTimeout(timer);
            await running;
            await host?.close();
            proxy.closeAllConnections();
            await new Promise((done) => proxy.close(() => done()));
        },
    };
}
//# sourceMappingURL=dev.js.map