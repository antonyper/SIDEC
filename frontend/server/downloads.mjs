import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { languageOf, localizedView } from './language.mjs';
import { localizeError } from './translations.mjs';

export function pdfRoute(pathname) {
  if (/^\/dom\/record-pdf(?:-es)?$/.test(pathname)) return {};
  const match = /^\/downloads\/(guides|liquidations)\/([1-9]\d{0,9})$/.exec(pathname);
  return match ? { target: { kind: match[1], id: Number(match[2]) } } : null;
}

export function exportRoute(pathname) {
  return /^\/dom\/admin-export(?:-es)?$/.test(pathname) ? {} : null;
}

export async function servePdf(incoming, outgoing, route, fetchPdf, allowedHosts) {
  const headers = {
    'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin',
  };
  const language = languageOf(incoming.headers.cookie);
  const host = incoming.headers.host?.toLowerCase().match(/^(\[[a-f\d:.]+\]|[a-z\d.-]+)(?::\d{1,5})?$/)?.[1];
  if (allowedHosts && !allowedHosts.includes(host)) {
    outgoing.writeHead(421, headers).end();
    return;
  }
  if (incoming.method !== 'GET') {
    outgoing.writeHead(405, { ...headers, Allow: 'GET' }).end();
    return;
  }
  const disconnected = new AbortController();
  outgoing.once('close', () => disconnected.abort());
  try {
    const response = await fetchPdf(incoming.headers.cookie, route.target,
      AbortSignal.any([disconnected.signal, AbortSignal.timeout(15_000)]));
    if (response === null || response.status === 401) {
      outgoing.writeHead(302, { ...headers, Location: '/dom/' + localizedView('login', language) }).end();
    } else if ([403, 404].includes(response.status)) {
      outgoing.writeHead(response.status, { ...headers, 'Content-Type': 'text/plain; charset=utf-8' })
        .end(localizeError('Record unavailable.', language));
    } else {
      const disposition = response.headers.get('content-disposition');
      if (!response.ok || response.headers.get('content-type') !== 'application/pdf' ||
          !disposition?.startsWith('attachment;') || !response.body) throw new Error('PDF unavailable');
      outgoing.writeHead(200, { ...headers, 'Content-Type': 'application/pdf', 'Content-Disposition': disposition });
      await pipeline(Readable.fromWeb(response.body), outgoing);
    }
  } catch {
    if (outgoing.headersSent || disconnected.signal.aborted) outgoing.destroy();
    else outgoing.writeHead(502, { ...headers, 'Content-Type': 'text/plain; charset=utf-8' })
      .end(localizeError('The PDF could not be generated.', language));
  }
}

export async function serveExport(incoming, outgoing, fetchExport, allowedHosts) {
  const headers = {
    'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin',
  };
  const language = languageOf(incoming.headers.cookie);
  const host = incoming.headers.host?.toLowerCase().match(/^(\[[a-f\d:.]+\]|[a-z\d.-]+)(?::\d{1,5})?$/)?.[1];
  if (allowedHosts && !allowedHosts.includes(host)) {
    outgoing.writeHead(421, headers).end();
    return;
  }
  if (incoming.method !== 'GET') {
    outgoing.writeHead(405, { ...headers, Allow: 'GET' }).end();
    return;
  }
  const disconnected = new AbortController();
  outgoing.once('close', () => disconnected.abort());
  try {
    const response = await fetchExport(incoming.headers.cookie,
      AbortSignal.any([disconnected.signal, AbortSignal.timeout(15_000)]));
    if (response === null || response.status === 401) {
      outgoing.writeHead(302, { ...headers, Location: '/dom/' + localizedView('login', language) }).end();
    } else if ([403, 404].includes(response.status)) {
      outgoing.writeHead(response.status, { ...headers, 'Content-Type': 'text/plain; charset=utf-8' })
        .end(localizeError('Record unavailable.', language));
    } else {
      const disposition = response.headers.get('content-disposition');
      if (!response.ok || response.headers.get('content-type') !== 'application/json' ||
          !disposition?.startsWith('attachment;') || !response.body) throw new Error('Export unavailable');
      outgoing.writeHead(200, { ...headers, 'Content-Type': 'application/json', 'Content-Disposition': disposition });
      await pipeline(Readable.fromWeb(response.body), outgoing);
    }
  } catch {
    if (outgoing.headersSent || disconnected.signal.aborted) outgoing.destroy();
    else outgoing.writeHead(502, { ...headers, 'Content-Type': 'text/plain; charset=utf-8' })
      .end(localizeError('The export could not be generated.', language));
  }
}
