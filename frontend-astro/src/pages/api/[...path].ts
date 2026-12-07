import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { Readable } from 'node:stream';
import type { APIRoute } from 'astro';
import { backendUrl } from '../../lib/api';
import { SESSION_COOKIE_NAMES } from '../../lib/session';

function endToEndHeaders(headers: Headers): Headers {
  const connection = headers.get('connection')?.split(',').map((name) => name.trim()).filter(Boolean) ?? [];
  for (const name of [
    'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization',
    'proxy-connection', 'te', 'trailer', 'transfer-encoding', 'upgrade',
    ...connection,
  ]) {
    headers.delete(name);
  }
  return headers;
}

const sessionNames = new Set<string>(SESSION_COOKIE_NAMES);

export const ALL: APIRoute = async ({ request, url }) => {
  const prefixEnd = url.pathname.indexOf('/', 1);
  const upstreamUrl = backendUrl(prefixEnd === -1 ? '/' : url.pathname.slice(prefixEnd));
  upstreamUrl.search = url.search;
  const headers = endToEndHeaders(new Headers(request.headers));
  headers.delete('host');

  const cookies = headers.get('cookie');
  if (cookies) {
    const forwarded = cookies.split(';').map((cookie) => cookie.trim())
      .filter((cookie) => cookie && !sessionNames.has(cookie.split('=', 1)[0].trim()));
    if (forwarded.length) headers.set('cookie', forwarded.join('; '));
    else headers.delete('cookie');
  }

  // Node's HTTP client keeps upstream Content-Encoding and body bytes in sync.
  const send = upstreamUrl.protocol === 'https:' ? httpsRequest : httpRequest;
  try {
    return await new Promise<Response>((resolve, reject) => {
      const upstream = send(upstreamUrl, {
        method: request.method,
        headers: Object.fromEntries(headers),
        signal: request.signal,
      }, (incoming) => {
        try {
          const status = incoming.statusCode ?? 502;
          const responseHeaders = new Headers();
          for (const [name, values] of Object.entries(incoming.headersDistinct)) {
            for (const value of values ?? []) responseHeaders.append(name, value);
          }
          endToEndHeaders(responseHeaders);
          const hasBody = request.method !== 'HEAD' && ![204, 205, 304].includes(status);
          if (!hasBody) incoming.resume();
          resolve(new Response(hasBody ? Readable.toWeb(incoming) : null, {
            status,
            statusText: incoming.statusMessage,
            headers: responseHeaders,
          }));
        } catch (error) {
          incoming.destroy();
          reject(error);
        }
      });

      upstream.on('error', reject);
      if (request.body) {
        const body = Readable.fromWeb(request.body);
        body.on('error', (error) => upstream.destroy(error));
        upstream.on('close', () => body.destroy());
        body.pipe(upstream);
      } else {
        upstream.end();
      }
    });
  } catch {
    return Response.json({ message: 'No se pudo conectar con el servicio.' }, { status: 502 });
  }
};
