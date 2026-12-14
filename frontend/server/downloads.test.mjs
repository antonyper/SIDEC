import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import test from 'node:test';
import { newSessionId } from '@luxel-framework/gateway';
import { exportRoute, pdfRoute, serveExport, servePdf } from './downloads.mjs';

process.env.SIDEC_LUXEL_BACKEND_URL = 'http://sidec-test.invalid';
process.env.LUXEL_SESSION_DELEGATE_SECRET = 'test-secret-with-at-least-thirty-two-characters';
const { createSession, fetchExport, fetchRecordPdf, views } = await import('./bindings.mjs');

class ResponseSink extends Writable {
  chunks = [];
  writeHead(status, headers) {
    this.status = status;
    this.headers = headers;
    this.headersSent = true;
    return this;
  }
  _write(chunk, _encoding, done) {
    this.chunks.push(chunk);
    done();
  }
}

test('a scoped PDF GET resolves the cookie, streams the backend attachment and maps authorization failures', async (t) => {
  const session = newSessionId();
  const document = '%PDF-1.7\nbackend byte stream';
  const downloads = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const dest = new URL(url);
    if (dest.pathname.endsWith('/sessions/validate')) {
      return Response.json({ principal: { userId: '7', roles: ['operador'], displayName: 'Operator' },
        createdAt: Date.now() - 1000, expiresAt: Date.now() + 60_000, accessToken: 'server-only-token' });
    }
    assert.equal(dest.search, '');
    assert.equal(options.headers.Authorization, 'Bearer server-only-token');
    downloads.push(dest.pathname);
    if (dest.pathname.endsWith('/liquidations/8')) return new Response(null, { status: 404 });
    return new Response(document, { headers: { 'Content-Type': 'application/pdf',
      'Content-Disposition': 'attachment; filename="guia-G000001.pdf"' } });
  });
  const get = async (path, cookie, method = 'GET') => {
    const sink = new ResponseSink();
    await servePdf({ method, headers: { cookie } }, sink, pdfRoute(path), fetchRecordPdf);
    return sink;
  };
  assert.equal(pdfRoute('/api/guias/1/pdf'), null);
  const anonymous = await get('/downloads/guides/1');
  assert.equal(anonymous.status, 302);
  assert.equal(anonymous.headers.Location, '/dom/login-es');
  const cookie = '__Host-luxel_session=' + session;
  const unknownHost = new ResponseSink();
  await servePdf({ method: 'GET', headers: { cookie, host: 'unknown.invalid' } }, unknownHost,
    pdfRoute('/downloads/guides/1'), fetchRecordPdf, ['sidec.example']);
  assert.equal(unknownHost.status, 421);
  const download = await get('/downloads/guides/1', cookie);
  assert.equal(download.status, 200);
  assert.equal(download.headers['Content-Disposition'], 'attachment; filename="guia-G000001.pdf"');
  assert.equal(download.headers['Cache-Control'], 'private, no-store');
  assert.equal(Buffer.concat(download.chunks).toString(), document);
  assert.equal((await get('/downloads/liquidations/8', cookie)).status, 404);
  assert.equal((await get('/downloads/liquidations/8', cookie, 'POST')).status, 405);
  assert.deepEqual(downloads, ['/aegis/v1/pdf/guides/1', '/aegis/v1/pdf/liquidations/8']);
});

test('detail download is tied to its rendered action and consumed once by the host route', async (t) => {
  const id = newSessionId();
  const session = createSession('7', 'OPERADOR', 'server-only-token', 'Operator', id);
  session.selectedRecordKind = 'guides';
  session.selectedRecord = 9;
  const detail = views.find((view) => view.viewId === 'catalog-detail-es');
  let responseStatus = 'EN_VENTA';
  t.mock.method(globalThis, 'fetch', async (url) => {
    const target = new URL(url);
    if (target.pathname.endsWith('/sessions/validate')) {
      return Response.json({ principal: { userId: '7', roles: ['operador'], displayName: 'Operator' },
        createdAt: Date.now() - 1000, expiresAt: Date.now() + 60_000, accessToken: 'server-only-token' });
    }
    if (target.pathname.includes('/pdf/')) {
      assert.equal(target.pathname, '/aegis/v1/pdf/guides/9');
      return new Response('%PDF-1.7', { headers: { 'Content-Type': 'application/pdf' } });
    }
    assert.equal(target.searchParams.get('record_id'), '9');
    return Response.json({ stateVersion: '32', state: {
      'record.title': 'Guide G9', 'record.target': { id: 9, kind: 'guides', version: '32', status: responseStatus },
      'record.kind': 'Guide', 'record.date': '2026-12-07', 'record.notes': '—', 'record.code': 'G9',
      'record.notesLabel': 'Notes', 'record.dateLabel': 'Date', 'record.status': responseStatus,
      'record.related': [], 'record.items': [], 'record.adminActions': [], 'record.editableMovements': [],
      'record.total': 0, 'record.page': 1,
    } });
  });
  const { zones, stateVersion } = await detail.load(session);
  session.selectedRecord = 99;
  responseStatus = 'ANULADA';
  const param = zones['flow-pdf'].items[0].key;
  const event = { event: 'record.download', param, stateVersion, payload: {} };
  assert.equal((await detail.handleEvent(session, event)).navigate, 'record-pdf-es');
  assert.equal((await detail.handleEvent(session, event)).code, 'VALIDATION');
  const cookie = '__Host-luxel_session=' + id;
  assert.equal((await fetchRecordPdf(cookie)).status, 200);
  assert.equal((await fetchRecordPdf(cookie)).status, 404);
});

test('admin export is ADMIN-only, tied to its rendered action and consumed once by the host route', async (t) => {
  const id = newSessionId();
  const session = createSession('1', 'ADMIN', 'server-only-token', 'Admin', id);
  const users = views.find((view) => view.viewId === 'users-es');
  const dump = JSON.stringify({ agencias: [] });
  t.mock.method(globalThis, 'fetch', async (url) => {
    const target = new URL(url);
    if (target.pathname.endsWith('/sessions/validate')) {
      return Response.json({ principal: { userId: '1', roles: ['admin'], displayName: 'Admin' },
        createdAt: Date.now() - 1000, expiresAt: Date.now() + 60_000, accessToken: 'server-only-token' });
    }
    assert.equal(target.pathname, '/aegis/v1/export');
    assert.equal(target.search, '');
    return new Response(dump, { headers: { 'Content-Type': 'application/json',
      'Content-Disposition': 'attachment; filename="sidec-export-2026-12-14.json"' } });
  });
  const event = { event: 'admin.export', param: 0, stateVersion: '1', payload: {} };
  assert.equal((await users.handleEvent(session, event)).navigate, 'admin-export-es');
  assert.equal((await users.handleEvent(session, event)).code, 'VALIDATION');
  const cookie = '__Host-luxel_session=' + id;
  const get = async () => {
    const sink = new ResponseSink();
    await serveExport({ method: 'GET', headers: { cookie } }, sink, fetchExport);
    return sink;
  };
  const download = await get();
  assert.equal(download.status, 200);
  assert.equal(download.headers['Content-Disposition'], 'attachment; filename="sidec-export-2026-12-14.json"');
  assert.equal(Buffer.concat(download.chunks).toString(), dump);
  assert.equal((await get()).status, 404);
  assert.equal(exportRoute('/api/admin/export'), null);
  assert.ok(exportRoute('/dom/admin-export-es'));
});
