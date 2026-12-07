import { backendUrl } from '../api';

export async function downloadPdf(token: string, path: string, signal: AbortSignal): Promise<Response> {
  try {
    const upstream = await fetch(backendUrl(path), {
      headers: { Accept: 'application/pdf', Authorization: `Bearer ${token}` },
      redirect: 'manual',
      signal,
    });
    const headers = new Headers({ 'Cache-Control': 'no-store' });
    // FastAPI supplies the attachment filename. Fetch can decode the body, so omit its length and encoding.
    for (const name of ['Content-Type', 'Content-Disposition']) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(upstream.body, { status: upstream.status, headers });
  } catch {
    return new Response('No se pudo generar el PDF.', { status: 502 });
  }
}
