import { Buffer } from 'node:buffer';
import { env } from 'node:process';
import type { AstroCookies } from 'astro';
import { api } from './api';

export type SessionUser = NonNullable<App.Locals['user']> & { activo: boolean };

export const SESSION_COOKIE_NAMES = ['sidec_session', '__Host-sidec_session'] as const;

const secure = env.COOKIE_SECURE !== 'false';
const cookieName = SESSION_COOKIE_NAMES[secure ? 1 : 0];
const cookieOptions = { httpOnly: true, sameSite: 'lax', path: '/', secure } as const;

export function readSession(cookies: AstroCookies): string | null {
  return cookies.get(cookieName)?.value || null;
}

export function clearSession(cookies: AstroCookies): void {
  cookies.delete(cookieName, cookieOptions);
}

export async function startSession(cookies: AstroCookies, username: string, password: string) {
  const { access_token: token } = await api<{ access_token: string }>(null, '/auth/login', {
    method: 'POST',
    json: { username, password },
  });
  // The claim sets the cookie lifetime only. FastAPI verifies the token.
  const { exp } = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()) as {
    exp?: number;
  };
  const maxAge = typeof exp === 'number' ? Math.floor(exp - Date.now() / 1000) : 0;
  if (!Number.isSafeInteger(maxAge) || maxAge <= 0) throw new Error('Invalid session expiry');
  cookies.set(cookieName, token, { ...cookieOptions, maxAge });
}

export function safeNext(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return;
  if (Array.from(value).some((char) => char === '\\' || char.charCodeAt(0) <= 32 || char === '\x7f')) return;

  const url = new URL(value, 'http://localhost');
  if (url.origin !== 'http://localhost' || url.pathname.startsWith('//')) return;
  return url.pathname + url.search + url.hash;
}
