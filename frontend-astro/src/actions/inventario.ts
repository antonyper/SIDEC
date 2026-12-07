import { ActionError, defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { recordId, throwActionError } from '../lib/a3';
import { api } from '../lib/api';
import { isManualMovement, manualMovementTypes, type Movement } from '../lib/resources/inventario';

const invalidMovement = 'Revisa los datos del movimiento.';
const invalidQuantityOrDate = 'Introduce una cantidad y una fecha válidas.';

export const inventarioActions = {
  guardarMovimiento: defineAction({
    accept: 'form',
    input: z.object({
      tipo: z.enum(manualMovementTypes, { error: invalidMovement }),
      cantidad: z.string({ error: invalidQuantityOrDate })
        .trim()
        .regex(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/, invalidQuantityOrDate)
        .refine((value) => (value.split('.')[1]?.length ?? 0) <= 2 &&
          Number(value) > 0 && Number(value) <= 99_999_999.99,
          'Producto o cantidad no válidos.')
        .transform(Number),
      fecha: z.iso.date({ error: invalidQuantityOrDate }),
      observacion: z.string().max(500, invalidMovement).trim().optional(),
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
