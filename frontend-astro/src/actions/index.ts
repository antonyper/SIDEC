import { ActionError, defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { ApiError } from '../lib/api';
import { clearSession, safeNext, startSession } from '../lib/session';
import { agenciaActions } from './agencias';
import { productoActions } from './productos';
import { usuarioActions } from './usuarios';
import { a3Actions } from './guias';

const credentialsError = 'No se pudo iniciar sesión. Revisa tus credenciales.';

export const server = {
  ...agenciaActions,
  ...productoActions,
  ...usuarioActions,
  ...a3Actions,
  login: defineAction({
    accept: 'form',
    input: z.object({
      username: z.string().min(1).max(50),
      password: z.string().min(1).max(128),
      next: z.string().nullish(),
    }),
    async handler({ username, password, next }, { cookies, routePattern }) {
      if (routePattern !== '/login') {
        throw new ActionError({ code: 'NOT_FOUND' });
      }

      try {
        await startSession(cookies, username, password);
      } catch (error) {
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
          throw new ActionError({
            code: error.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN',
            message: credentialsError,
          });
        }
        throw new ActionError({
          code: 'SERVICE_UNAVAILABLE',
          message: 'No se pudo iniciar sesión. Inténtalo de nuevo.',
        });
      }
      return { next: safeNext(next) ?? '/' };
    },
  }),
  logout: defineAction({
    accept: 'form',
    handler(_, { cookies, locals, routePattern }) {
      if (!locals.user || routePattern !== '/logout') {
        throw new ActionError({ code: 'NOT_FOUND' });
      }
      clearSession(cookies);
    },
  }),
};
