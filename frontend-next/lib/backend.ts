import "server-only";

export function backendFetch(path: string, init: RequestInit = {}, token?: string) {
  const origin = process.env.BACKEND_URL ?? "http://localhost:8000";
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return fetch(new URL(path, origin), {
    ...init,
    headers,
    cache: "no-store",
    redirect: "error",
  });
}
