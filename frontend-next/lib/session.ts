import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Usuario } from "./auth";
import { backendFetch } from "./backend";
import { SESSION_COOKIE, sessionCookieOptions } from "./session-cookie";

export async function sessionToken() {
  return (await cookies()).get(SESSION_COOKIE)?.value;
}

export async function createSession(token: string) {
  (await cookies()).set(SESSION_COOKIE, token, { ...sessionCookieOptions, maxAge: 12 * 60 * 60 });
}

export async function clearSession() {
  (await cookies()).set(SESSION_COOKIE, "", { ...sessionCookieOptions, maxAge: 0 });
}

export const verifySession = cache(async () => {
  const token = await sessionToken();
  if (!token) redirect("/login");

  const user = await backendFetch("/auth/me", {}, token)
    .then((response) => response.ok ? response.json() as Promise<Usuario> : null)
    .catch(() => null);

  // Server Components cannot modify cookies. The logout handler clears this cookie
  // before /login, which otherwise sends any session cookie back to the workspace.
  if (!user) redirect("/logout");
  return user;
});
