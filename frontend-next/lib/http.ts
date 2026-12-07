export class ApiError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
  }
}

export async function parseResponse<T>(res: Response): Promise<T> {
  if (res.ok) {
    return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
  }

  let mensaje = `Error ${res.status}`;
  try {
    const body = await res.json();
    if (typeof body?.message === "string") {
      mensaje = body.message;
    } else if (Array.isArray(body?.detail)) {
      mensaje = body.detail
        .map((item: { loc?: string[]; msg?: string }) =>
          [item.loc?.at(-1), item.msg].filter(Boolean).join(": ")
        )
        .join(" | ");
    } else if (typeof body?.detail === "string") {
      mensaje = body.detail;
    }
  } catch {
    // Keep the status message when the response has no JSON body.
  }
  throw new ApiError(mensaje, res.status);
}

export function buildQuery(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : "";
}

export async function fetchApi(path: string, init?: RequestInit) {
  const response = await fetch(`/api${path}`, init);
  if (response.status === 401) window.location.replace("/login");
  return response;
}

export type ApiReader = <T>(path: string) => Promise<T>;

export function apiGet<T>(path: string): Promise<T> {
  return fetchApi(path).then((response) => parseResponse<T>(response));
}

export function apiSend<T>(
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  data?: unknown
): Promise<T> {
  return fetchApi(path, {
    method,
    headers: data !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: data !== undefined ? JSON.stringify(data) : undefined,
  }).then((res) => parseResponse<T>(res));
}
