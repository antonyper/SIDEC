import { ActionError, defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { recordId, throwActionError } from '../lib/a3';
import { api } from '../lib/api';
import { decimal } from '../lib/resources/guias';
import type { Collection } from '../lib/resources/cobranzas';

export const cobranzaActions = {
  registrarPago: defineAction({
    accept: 'form',
    // Validated in the handler with Luxel's messages, shown in the form status like Luxel's payment form.
    // An empty field arrives as null.
    input: z.object({ monto_pagado: z.string().trim().nullish() }),
    async handler({ monto_pagado: value }, { locals, params, routePattern }) {
      const typed = value ?? '';
      const id = recordId(params.id);
      if (!locals.user || !id || routePattern !== '/cobranzas/[id]/pago') {
        throw new ActionError({ code: 'NOT_FOUND' });
      }
      if (!/^-?\d{1,8}(?:[.,]\d+)?$/.test(typed)) throw new ActionError({ code: 'BAD_REQUEST', message: 'Introduce un importe válido.' });
      if (/[.,]\d{3,}$/.test(typed)) throw new ActionError({ code: 'BAD_REQUEST', message: 'Usa como máximo dos decimales.' });
      const monto_pagado = typed.startsWith('-') ? -1 : decimal(typed);
      let total = 0;
      try {
        total = Number((await api<Collection>(locals, `/cobranzas/${id}`)).monto);
      } catch (error) {
        throwActionError(error);
      }
      if (monto_pagado < 0 || monto_pagado > total) {
        throw new ActionError({ code: 'BAD_REQUEST', message: 'El importe pagado debe estar entre cero y el total de la cobranza.' });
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
