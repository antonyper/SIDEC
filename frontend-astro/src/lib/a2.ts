import { ActionError, isInputError } from 'astro:actions';
import { z } from 'astro/zod';
import { api, ApiError } from './api';

export type EstadoCatalogo = 'ACTIVO' | 'INACTIVO';
export const estadoInput = z.enum(['ACTIVO', 'INACTIVO'], { error: 'Elige un estado válido.' });

export function listFilters(url: URL) {
  const q = (url.searchParams.get('q') ?? '').trim().slice(0, 80);
  const estado = estadoInput.safeParse(url.searchParams.get('estado')).data;
  return { q, estado };
}

export function paginate<T>(items: T[], url: URL) {
  const size = 20;
  const requested = Number(url.searchParams.get('page'));
  const last = Math.max(1, Math.ceil(items.length / size));
  const page = Number.isSafeInteger(requested) ? Math.min(last, Math.max(1, requested)) : 1;
  const start = (page - 1) * size;
  return { page, hasNext: page < last, total: items.length, items: items.slice(start, start + size) };
}

export function recordId(value: string | undefined): number | undefined {
  if (!value || !/^[1-9]\d*$/.test(value)) return;
  const id = Number(value);
  if (Number.isSafeInteger(id)) return id;
}

export function requiredText(maximum: number, message: string) {
  return z.string({ error: message }).trim().min(1, { error: message })
    .max(maximum, { error: `Usa como máximo ${maximum} caracteres.` });
}

export function optionalText(maximum: number) {
  return z.string({ error: 'Introduce un texto válido.' }).trim()
    .max(maximum, { error: `Usa como máximo ${maximum} caracteres.` }).optional();
}

export async function loadA2<T>(response: ResponseInit, request: () => Promise<T>) {
  try {
    return { data: await request() };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    response.status = error.status;
    return { error: error.message };
  }
}

export function loadRecord<T>(
  response: ResponseInit,
  rawId: string | undefined,
  request: (id: number) => Promise<T>,
) {
  return loadA2(response, () => {
    const id = recordId(rawId);
    if (id === undefined) throw new ApiError(404, 'Registro no disponible.');
    return request(id);
  });
}

export async function writeA2<T>(
  locals: App.Locals,
  path: string,
  options: Parameters<typeof api>[2],
): Promise<T> {
  try {
    return await api<T>(locals, path, options);
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    throw new ActionError({ code: ActionError.statusToCode(error.status), message: error.message });
  }
}

export function requireRoute(context: { locals: App.Locals; routePattern: string }, route: string) {
  if (!context.locals.user) {
    throw new ActionError({ code: 'UNAUTHORIZED', message: 'La sesión ha caducado.' });
  }
  if (context.routePattern !== route) {
    throw new ActionError({ code: 'NOT_FOUND', message: 'Acción no disponible.' });
  }
}

export function requireRecord(
  context: Parameters<typeof requireRoute>[0] & { params: { id?: string } },
  route: string,
) {
  requireRoute(context, route);
  const id = recordId(context.params.id);
  if (id === undefined) {
    throw new ActionError({ code: 'NOT_FOUND', message: 'Registro no disponible.' });
  }
  return id;
}

export function statusEndpoint(estado: EstadoCatalogo) {
  return estado === 'ACTIVO' ? 'reactivar' : 'dar-baja';
}

export async function formState(request: Request, error?: ActionError) {
  const invalid = error && isInputError(error);
  const fields: Record<string, string[] | undefined> = invalid ? error.fields : {};
  // Astro validates a copy of the request before it calls the handler.
  const submitted = error && !['CONTENT_TOO_LARGE', 'UNSUPPORTED_MEDIA_TYPE'].includes(error.code)
    ? await request.formData().catch(() => undefined)
    : undefined;

  return {
    field: (name: string) => fields[name]?.[0],
    value: (name: string, initial = '') => {
      const value = submitted?.get(name);
      return typeof value === 'string' ? value : initial;
    },
    message: invalid ? undefined : error?.message,
  };
}
