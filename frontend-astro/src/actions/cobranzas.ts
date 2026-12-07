import { ActionError, defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { recordId, throwActionError } from '../lib/a3';
import { api } from '../lib/api';
import { decimal } from '../lib/resources/guias';

export const cobranzaActions = {
  registrarPago: defineAction({
    accept: 'form',
    input: z.object({
      monto_pagado: z.string({ error: 'Introduce el importe total pagado.' })
        .trim()
        .regex(/^\d{1,8}(?:[.,]\d{1,2})?$/, 'Introduce un importe válido con hasta dos decimales.')
        .transform(decimal),
    }),
    async handler({ monto_pagado }, { locals, params, routePattern }) {
      const id = recordId(params.id);
      if (!locals.user || !id || routePattern !== '/cobranzas/[id]/pago') {
        throw new ActionError({ code: 'NOT_FOUND' });
      }

      try {
        await api(locals, `/cobranzas/${id}`, { method: 'PUT', json: { monto_pagado } });
      } catch (error) {
        throwActionError(error);
      }
      return { href: `/cobranzas/${id}` };
    },
  }),
};
