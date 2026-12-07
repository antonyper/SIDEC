import { defineMiddleware, sequence } from 'astro:middleware';
import { api, ApiError } from './lib/api';
import { isAdminPath, matchesPath } from './lib/navigation';
import { clearSession, readSession, safeNext } from './lib/session';
import type { SessionUser } from './lib/session';

const securityHeaders = defineMiddleware(async ({ locals, routePattern }, next) => {
  const response = await next();
  const headers = new Headers(response.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Permissions-Policy', 'camera=(), geolocation=(), microphone=()');

  if (routePattern === '/login' ||
      (locals.user && headers.get('Content-Type')?.includes('text/html'))) {
    headers.set('Cache-Control', 'no-store');
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
});

const auth = defineMiddleware(async ({ cookies, locals, url, routePattern, redirect }, next) => {
  locals.user = null;
  locals.token = null;

  const { pathname, search } = url;
  if (matchesPath(pathname, '/_astro') || pathname.startsWith('/favicon') ||
      matchesPath(pathname, '/api') || matchesPath(routePattern, '/api')) {
    return next();
  }

  const isLogin = routePattern === '/login';
  const token = readSession(cookies);
  if (token) {
    try {
      const { activo, id, username, nombre, rol } = await api<SessionUser>(token, '/auth/me');
      if (activo) {
        locals.user = { id, username, nombre, rol };
        locals.token = token;
        return isLogin ? redirect('/') : next();
      }
    } catch (error) {
      if (!(error instanceof ApiError) || (error.status !== 401 && error.status !== 403)) {
        if (isLogin) return next();
        return new Response('No se pudo verificar la sesión. Inténtalo de nuevo.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
        });
      }
    }
  }

  if (token || !isLogin) clearSession(cookies);
  if (isLogin) return next();

  const destination = safeNext(pathname + search);
  const query = destination ? '?' + new URLSearchParams({ next: destination }) : '';
  return redirect('/login' + query, 302);
});

const roles = defineMiddleware(({ locals, url, routePattern }, next) => {
  if (locals.user?.rol === 'OPERADOR' && (isAdminPath(url.pathname) || isAdminPath(routePattern))) {
    return next('/403');
  }
  return next();
});

// Wrap both authorization steps so redirects and denied responses get the headers, too.
export const onRequest = sequence(securityHeaders, auth, roles);
