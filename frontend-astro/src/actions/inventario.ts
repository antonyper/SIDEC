import { ActionError, defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { recordId, throwActionError } from '../lib/a3';
import { api } from '../lib/api';
import { decimal } from '../lib/resources/guias';
import { isManualMovement, manualMovementTypes, type Movement } from '../lib/resources/inventario';

export const inventarioActions = {
  guardarMovimiento: defineAction({
    accept: 'form',
    input: z.object({
      tipo: z.enum(manualMovementTypes, { error: 'Elige un tipo de movimiento válido.' }),
      cantidad: z.string({ error: 'Introduce una cantidad.' })
        .trim()
        .regex(/^\d{1,8}(?:[.,]\d{1,2})?$/, 'Introduce una cantidad válida con hasta dos decimales.')
        .transform(decimal)
        .pipe(z.number().positive('La cantidad debe ser mayor que cero.')),
      fecha: z.iso.date({ error: 'Introduce una fecha válida.' }),
      observacion: z.string().trim().max(500, 'Introduce como máximo 500 caracteres.').optional(),
    }),
    async handler(movement, { locals, params, routePattern }) {
      if (locals.user?.rol !== 'ADMIN') {
        throw new ActionError({ code: 'FORBIDDEN', message: 'Se requiere acceso de administrador.' });
      }

      const id = recordId(params.id);
      const movId = recordId(params.movId);
      const creating = routePattern === '/inventario/[id]/movimientos/nuevo';
      const editing = routePattern === '/inventario/[id]/movimientos/[movId]/editar' && movId;
      if (!id || (!creating && !editing)) {
        throw new ActionError({ code: 'NOT_FOUND', message: 'Movimiento no disponible.' });
      }

      try {
        if (editing) {
          const movements = await api<Movement[]>(locals, `/inventario/${id}/movimientos`);
          const current = movements.find((item) => item.id === movId);
          if (!current || !isManualMovement(current)) {
            throw new ActionError({ code: 'NOT_FOUND', message: 'Movimiento no disponible.' });
          }
          await api(locals, `/inventario/movimientos/${movId}`, {
            method: 'PUT', json: { ...movement, observacion: movement.observacion || null },
          });
        } else {
          await api(locals, '/inventario/movimientos', {
            method: 'POST', json: { ...movement, producto_id: id, observacion: movement.observacion || null },
          });
        }
      } catch (error) {
        throwActionError(error);
      }
      return { href: `/inventario/${id}` };
    },
  }),
};
