import { ActionError, defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { estadoInput, optionalText, requiredText, requireRecord, requireRoute, statusEndpoint, writeA2 } from '../lib/a2';
import type { Producto } from '../lib/resources/productos';

const priceError = 'Introduce un precio válido con dos decimales.';
const productoInput = z.object({
  nombre: requiredText(100, 'El nombre del producto es obligatorio.'),
  categoria: optionalText(50),
  precio: z.string({ error: priceError }).trim()
    .regex(/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/, { error: priceError })
    .transform(Number).pipe(z.number().max(99_999_999.99, { error: priceError })),
});

export const productoActions = {
  crearProducto: defineAction({
    accept: 'form',
    input: productoInput,
    async handler({ nombre, categoria, precio }, context) {
      requireRoute(context, '/productos/nuevo');
      const { id } = await writeA2<Producto>(context.locals, '/productos', {
        method: 'POST', json: { nombre, categoria: categoria || null, precio },
      });
      return { id };
    },
  }),
  editarProducto: defineAction({
    accept: 'form',
    input: productoInput,
    async handler({ nombre, categoria, precio }, context) {
      const id = requireRecord(context, '/productos/[id]/editar');
      const path = `/productos/${id}`;

      // The REST PUT keeps the previous value when it receives an empty category or a zero price.
      if (!categoria || precio === 0) {
        const actual = await writeA2<Producto>(context.locals, path, {});
        if (!categoria && actual.categoria) {
          throw new ActionError({ code: 'BAD_REQUEST', message: 'El servicio no permite quitar la categoría de un producto.' });
        }
        if (precio === 0 && actual.precio !== 0) {
          throw new ActionError({ code: 'BAD_REQUEST', message: 'El servicio no permite cambiar a cero el precio de un producto.' });
        }
      }

      await writeA2<Producto>(context.locals, path, {
        method: 'PUT', json: { nombre, categoria, precio },
      });
    },
  }),
  cambiarEstadoProducto: defineAction({
    accept: 'form',
    input: z.object({ estado: estadoInput }),
    async handler({ estado }, context) {
      const id = requireRecord(context, '/productos/[id]/estado');
      await writeA2<Producto>(context.locals, `/productos/${id}/${statusEndpoint(estado)}`, { method: 'PATCH' });
    },
  }),
  eliminarProducto: defineAction({
    accept: 'form',
    input: z.object({}),
    async handler(_, context) {
      const id = requireRecord(context, '/productos/[id]/eliminar');
      await writeA2(context.locals, `/productos/${id}`, { method: 'DELETE' });
    },
  }),
};
