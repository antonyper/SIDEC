import { env } from 'node:process';

type Query = Record<string, string | number | boolean | null | undefined>;
type ApiOptions = { method?: string; json?: unknown; query?: Query };

export class ApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

export function backendUrl(path: string): URL {
  const url = new URL(env.BACKEND_URL ?? 'http://127.0.0.1:8000');
  url.pathname = url.pathname.replace(/\/$/, '') + path;
  return url;
}

type ErrorBody = {
  message?: unknown;
  detail?: string | { loc?: (string | number)[]; msg?: string }[];
};

async function errorMessage(response: Response): Promise<string> {
  const body: ErrorBody | null = await response.json().catch(() => null);
  if (typeof body?.message === 'string') return body.message;
  if (typeof body?.detail === 'string') return body.detail;
  if (Array.isArray(body?.detail)) {
    const messages = body.detail
      .map((issue) => [issue.loc?.at(-1), issue.msg].filter((part) => part != null).join(': '))
      .filter(Boolean);
    if (messages.length) return messages.join(' | ');
  }
  return `Error ${response.status}`;
}

export async function api<T>(
  auth: Pick<App.Locals, 'token'> | string | null,
  path: string,
  { method = 'GET', json, query }: ApiOptions = {},
): Promise<T> {
  const token = typeof auth === 'string' ? auth : auth?.token;
  const url = backendUrl(path);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value != null && value !== '') url.searchParams.set(key, String(value));
  }

  const headers = new Headers({ Accept: 'application/json' });
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (json !== undefined) headers.set('Content-Type', 'application/json');

  const signal = AbortSignal.timeout(10_000);
  try {
    const response = await fetch(url, {
      method,
      headers,
      body: json === undefined ? undefined : JSON.stringify(json),
      redirect: 'manual',
      signal,
    });
    if (!response.ok) throw new ApiError(response.status, await errorMessage(response));
    return (response.status === 204 ? undefined : await response.json()) as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (signal.aborted) throw new ApiError(504, 'El servicio tardó demasiado en responder.');
    throw new ApiError(502, 'No se pudo obtener una respuesta del servicio.');
  }
}
