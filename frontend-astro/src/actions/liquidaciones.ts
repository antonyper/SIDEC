import { ActionError, defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { recordId, throwActionError } from '../lib/a3';
import { api } from '../lib/api';
import { canLiquidateGuide, type Guide } from '../lib/resources/guias';
import {
  readLiquidationDraft, withLiquidationPrice, type LiquidableGuide, type Liquidation,
} from '../lib/resources/liquidaciones';

const amount = /^\d{1,8}(?:\.\d{1,2})?$/;
const invalidLine = 'Revisa las devoluciones, el precio y el porcentaje de cada línea.';

export const liquidacionActions = {
  crearLiquidacion: defineAction({
    accept: 'form',
    input: z.instanceof(FormData).transform((form) => ({
      ...readLiquidationDraft(form),
      intent: String(form.get('intent') ?? 'guardar'),
    })).pipe(z.object({
      guia_id: z.string(),
      fecha: z.string(),
      observacion: z.string(),
      pago_a_cuenta: z.string(),
      lineas: z.array(z.object({
        id: z.string(), devuelta: z.string(), tasa: z.string(), precio: z.string(),
        tasaAnterior: z.string(), precioAnterior: z.string(),
      })),
      intent: z.string().regex(/^(guardar|recalcular|quitar:\d+)$/, 'Acción no disponible.'),
    }).superRefine((draft, context) => {
      function issue(path: (string | number)[], message: string) {
        context.addIssue({ code: 'custom', path, message });
      }
      if (!recordId(draft.guia_id)) issue(['guia_id'], 'No se encontró la guía.');
      if (draft.intent !== 'guardar') return;
      if (!z.iso.date().safeParse(draft.fecha).success) issue(['fecha'], 'Introduce una fecha válida.');
      if (draft.observacion.length > 500 || draft.observacion.includes('\0')) issue(['observacion'], 'Introduce una observación válida.');
      if (!draft.lineas.length) issue(['lineas'], 'Selecciona al menos un producto para liquidar.');
      if (Number(draft.pago_a_cuenta) < 0) issue(['pago_a_cuenta'], 'El pago a cuenta no puede ser negativo.');
      else if (draft.pago_a_cuenta && !amount.test(draft.pago_a_cuenta)) issue(['pago_a_cuenta'], 'Introduce un pago a cuenta válido.');
      draft.lineas.forEach((line, index) => {
        if (!recordId(line.id)) issue(['lineas', index, 'id'], 'Producto no disponible.');
        if (line.devuelta && !/^\d{1,8}$/.test(line.devuelta)) {
          issue(['lineas', index, 'devuelta'], invalidLine);
        }
        if (!amount.test(line.tasa) || Number(line.tasa) > 100) {
          issue(['lineas', index, 'tasa'], invalidLine);
        }
        if (!amount.test(line.precio)) {
          issue(['lineas', index, 'precio'], line.precio ? invalidLine : 'Introduce un precio a liquidar válido.');
        }
      });
    })),
    async handler({ intent, ...draft }, { locals, routePattern }) {
      if (!locals.user || routePattern !== '/liquidaciones/nueva') throw new ActionError({ code: 'NOT_FOUND' });
      const guia_id = Number(draft.guia_id);
      if (intent !== 'guardar') {
        if (intent.startsWith('quitar:')) draft.lineas = draft.lineas.filter(({ id }) => id !== intent.slice(7));
        return { draft };
      }

      try {
        const [guide, available] = await Promise.all([
          api<Guide>(locals, `/guias/${guia_id}`),
          api<LiquidableGuide>(locals, `/liquidaciones/guia/${guia_id}`),
        ]);
        if (!canLiquidateGuide(guide.estado)) {
          throw new ActionError({ code: 'BAD_REQUEST', message: 'No se encontró la guía.' });
        }
        const byId = new Map(available.detalles.map((line) => [line.detalle_guia_id, line]));
        const detalles = draft.lineas.map((line) => {
          const detalle_guia_id = Number(line.id);
          const current = byId.get(detalle_guia_id);
          if (!current) throw new ActionError({
            code: 'BAD_REQUEST',
            message: `El producto con detalle de guía ${detalle_guia_id} no está disponible para liquidar.`,
          });

          return {
            detalle_guia_id,
            cantidad_devuelta: Number(line.devuelta),
            precio_a_liquidar: Number(withLiquidationPrice(line, current).precio),
          };
        });
        const saved = await api<Liquidation>(locals, '/liquidaciones', {
          method: 'POST',
          json: {
            guia_id, fecha: draft.fecha, observacion: draft.observacion || undefined,
            pago_a_cuenta: draft.pago_a_cuenta ? Number(draft.pago_a_cuenta) : undefined, detalles,
          },
        });
        return { href: `/liquidaciones/${saved.id}` };
      } catch (error) {
        throwActionError(error);
      }
    },
  }),
  anularLiquidacion: defineAction({
    accept: 'form',
    input: z.object({}),
    async handler(_, { locals, params, routePattern }) {
      const id = recordId(params.id);
      if (!locals.user || !id || routePattern !== '/liquidaciones/[id]/anular') {
        throw new ActionError({ code: 'NOT_FOUND' });
      }
      try {
        await api(locals, `/liquidaciones/${id}/anular`, { method: 'PATCH' });
      } catch (error) {
        throwActionError(error);
      }
      return { href: `/liquidaciones/${id}` };
    },
  }),
};
