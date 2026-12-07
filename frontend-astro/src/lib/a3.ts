import { ActionError } from 'astro:actions';
import { api, ApiError } from './api';
import type { Product } from './resources/guias';

export function recordId(value: string | undefined): number | undefined {
  if (!value || !/^\d+$/.test(value)) return;
  const id = Number(value);
  if (id > 0 && id <= 2_147_483_647) return id;
}

export function searchQuery(params: URLSearchParams): string {
  return (params.get('q') ?? '').trim().slice(0, 80);
}

export function matchesQuery(query: string, ...values: string[]): boolean {
  const needle = query.toLocaleLowerCase('es-PE');
  return values.some((value) => value.toLocaleLowerCase('es-PE').includes(needle));
}

export function paginate<T>(rows: T[], params: URLSearchParams) {
  const size = 20;
  const lastPage = Math.max(1, Math.ceil(rows.length / size));
  const page = Math.min(lastPage, recordId(params.get('page') ?? undefined) ?? 1);
  return { items: rows.slice((page - 1) * size, page * size), total: rows.length, page, hasNext: page < lastPage };
}

export function pastLastPage(url: URL, page: number): boolean {
  const requested = recordId(url.searchParams.get('page') ?? undefined);
  return requested !== undefined && requested > page;
}

export function newestFirst(a: { fecha: string; id: number }, b: { fecha: string; id: number }): number {
  return b.fecha.localeCompare(a.fecha) || b.id - a.id;
}

export function todayInLima(): string {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export async function readA3<T>(load: () => Promise<T>) {
  try {
    return { data: await load(), error: undefined };
  } catch (error) {
    if (error instanceof ApiError) return { data: undefined, error };
    throw error;
  }
}

export function throwActionError(error: unknown): never {
  if (!(error instanceof ApiError)) throw error;
  throw new ActionError({ code: ActionError.statusToCode(error.status), message: error.message });
}

export function formValue(form: FormData | null, name: string): string {
  const value = form?.get(name);
  return typeof value === 'string' ? value : '';
}

export async function submittedForm(request: Request, error: ActionError): Promise<FormData | null> {
  if (error.status === 413 || error.status === 415) return null;
  return request.formData().catch(() => null);
}

export async function productNames(locals: App.Locals, ids: number[]): Promise<Map<number, string>> {
  if (ids.length === 0) return new Map();

  const products = await api<Product[]>(locals, '/productos');
  const names = new Map(products.map(({ id, nombre }) => [id, nombre]));
  // The catalog omits deleted products. The guide keeps its references.
  const archived = [...new Set(ids)].filter((id) => !names.has(id));
  await Promise.all(archived.map(async (id) => {
    try {
      const product = await api<Product>(locals, `/productos/${id}`);
      names.set(id, product.nombre);
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 404) throw error;
    }
  }));
  return names;
}
