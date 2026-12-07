import type { NextRequest } from "next/server";
import { backendFetch } from "@/lib/backend";
import { clearSession, sessionToken } from "@/lib/session";

const modules = new Set([
  "agencias", "cobranzas", "guias", "inventario", "liquidaciones", "productos", "reportes", "usuarios",
]);

async function forward(request: NextRequest, context: RouteContext<"/api/[...path]">) {
  const { path } = await context.params;
  const authMe = path.length === 2 && path[0] === "auth" && path[1] === "me" &&
    (request.method === "GET" || request.method === "HEAD");
  if ((!modules.has(path[0]) && !authMe) || path.some((part) => !/^[\w-]+$/.test(part))) {
    return new Response(null, { status: 404 });
  }

  const token = await sessionToken();
  if (!token) return new Response(null, { status: 401 });

  const headers = new Headers();
  for (const name of ["content-type", "accept"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }

  let upstream: Response;
  try {
    upstream = await backendFetch(`/${path.join("/")}${request.nextUrl.search}`, {
      method: request.method,
      headers,
      body: request.body ? await request.arrayBuffer() : undefined,
    }, token);
  } catch {
    return new Response(null, { status: 502 });
  }

  if (upstream.status === 401) await clearSession();

  const responseHeaders = new Headers();
  for (const name of ["content-type", "content-disposition"]) {
    const value = upstream.headers.get(name);
    if (value) responseHeaders.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
}

export {
  forward as GET, forward as HEAD, forward as POST, forward as PUT,
  forward as PATCH, forward as DELETE, forward as OPTIONS,
};
