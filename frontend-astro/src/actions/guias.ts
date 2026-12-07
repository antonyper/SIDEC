import { ActionError, defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { recordId, throwActionError } from '../lib/a3';
import { api } from '../lib/api';
import {
  decimal, editableGuideStatuses, guidePrice, guideQuantity, guideRate, maxGuideLines,
  newGuideLine, readGuideDraft, withProductPrice, type Agency, type Guide, type Product,
} from '../lib/resources/guias';
import { cobranzaActions } from './cobranzas';
import { inventarioActions } from './inventario';
import { liquidacionActions } from './liquidaciones';

const validRate = (value: string) => guideRate.test(value) && decimal(value) <= 100;
const completeLine = 'Completa producto, cantidad, precio y porcentaje de cobro en cada línea.';
const invalidLine = 'Revisa la cantidad, el precio y el porcentaje de cada línea.';
const validNumberAndNotes = 'Introduce un número de guía y notas válidos.';

function guideFormAction(editing: boolean) {
  return defineAction({
    accept: 'form',
    input: z.instanceof(FormData).transform((form) => ({
      ...readGuideDraft(form),
      intent: String(form.get('intent') ?? 'guardar'),
    })).pipe(z.object({
      numero: z.string(),
      fecha: z.string(),
      agencia: z.string(),
      estado: z.string(),
      tasaSugerida: z.string(),
      notas: z.string(),
      busqueda: z.string().max(80, 'Introduce como máximo 80 caracteres.'),
      filtro: z.string().max(80),
      lineas: z.array(z.object({
        detalleGuiaId: z.string(), producto: z.string(), cantidad: z.string(), precio: z.string(), tasa: z.string(),
        productoAnterior: z.string(), precioAnterior: z.string(),
      })),
      intent: z.string().regex(/^(guardar|tasas|buscar|limpiar|anadir|quitar:\d+)$/, 'Acción no disponible.'),
    }).superRefine((draft, context) => {
      function issue(path: (number | string)[], message: string) {
        context.addIssue({ code: 'custom', path, message });
      }

      if (!editing && draft.lineas.length > maxGuideLines) {
        issue(['lineas'], 'Una guía puede tener hasta 30 líneas de productos.');
      }
      if (draft.intent !== 'guardar') return;

      const number = draft.numero.trim();
      const dateAndAgency = 'Elige una fecha y una agencia válidas.';
      if (!number && editing) issue(['numero'], 'El número de guía es obligatorio.');
      else if (!number || number.length > 10 || /[\p{C}\p{Z}]/u.test(number.replaceAll(' ', ''))) {
        issue(['numero'], validNumberAndNotes);
      }
      if (!z.iso.date().safeParse(draft.fecha).success) issue(['fecha'], editing ? 'Introduce una fecha válida.' : dateAndAgency);
      if (!recordId(draft.agencia)) issue(['agencia'], editing ? 'Selecciona una agencia.' : dateAndAgency);
      if (editing && !editableGuideStatuses.some((status) => status === draft.estado)) issue(['estado'], 'Elige un estado válido.');
      if (draft.notas.length > 500) issue(['notas'], editing ? 'Introduce una observación válida.' : validNumberAndNotes);
      if (draft.lineas.length === 0) issue(['lineas'], editing ? 'La guía debe tener al menos un producto.' : 'Añade entre 1 y 30 productos.');

      const quantity = editing ? /^[1-9]\d{0,7}$/ : guideQuantity;
      draft.lineas.forEach((line, index) => {
        if (!recordId(line.producto)) issue(['lineas', index, 'producto'], completeLine);
        if (!quantity.test(line.cantidad) || decimal(line.cantidad) < 1) {
          issue(['lineas', index, 'cantidad'], line.cantidad ? invalidLine : completeLine);
        }
        if (line.precio && !guidePrice.test(line.precio)) {
          issue(['lineas', index, 'precio'], invalidLine);
        }
        if (!validRate(line.tasa) && !(editing && line.detalleGuiaId && !line.tasa)) {
          issue(['lineas', index, 'tasa'], line.tasa ? invalidLine : completeLine);
        }
      });
    })),
    async handler({ intent, ...draft }, { locals, routePattern, params }) {
      const id = recordId(params.id);
      if (!locals.user || (editing ? routePattern !== '/guias/[id]/editar' || !id : routePattern !== '/guias/nueva')) {
        throw new ActionError({ code: 'NOT_FOUND' });
      }

      try {
        const guide = editing ? await api<Guide>(locals, `/guias/${id}`) : null;
        if (guide?.estado === 'ANULADA') {
          throw new ActionError({ code: 'BAD_REQUEST', message: "El estado 'Anulada' no se cambia editando la guía: usa el botón Anular o Reactivar." });
        }
        const originals = new Map(guide?.detalles.map((line) => [line.id, line]));
        if (intent !== 'guardar') {
          if (intent === 'anadir') {
            if (!editing && draft.lineas.length >= maxGuideLines) {
              throw new ActionError({ code: 'BAD_REQUEST', message: 'Una guía puede tener hasta 30 líneas de productos.' });
            }
            draft.lineas.push(newGuideLine(validRate(draft.tasaSugerida) ? draft.tasaSugerida : '20'));
          }
          if (intent.startsWith('quitar:')) {
            const index = Number(intent.slice(7));
            const original = originals.get(Number(draft.lineas[index]?.detalleGuiaId));
            if (original?.liquidaciones_activas.length) {
              throw new ActionError({ code: 'BAD_REQUEST', message: `No se puede eliminar el detalle de guía ${original.id} porque tiene una liquidación activa.` });
            }
            draft.lineas.splice(index, 1);
          }
          if (intent === 'limpiar') draft.busqueda = '';
          if (intent === 'limpiar' || intent === 'buscar') draft.filtro = draft.busqueda.trim();
          return { draft };
        }

        const query = editing ? undefined : { estado: 'ACTIVO' };
        const [agencies, products] = await Promise.all([
          api<Agency[]>(locals, '/agencias', { query }),
          api<Product[]>(locals, '/productos', { query }),
        ]);
        if (!agencies.some((agency) => agency.id === Number(draft.agencia))) {
          throw new ActionError({ code: 'BAD_REQUEST', message: 'Agencia no disponible.' });
        }
        const productsById = new Map(products.map((product) => [product.id, product]));
        const detalles = draft.lineas.map((line) => {
          const producto_id = Number(line.producto);
          const detalle_guia_id = editing && line.detalleGuiaId ? recordId(line.detalleGuiaId) : undefined;
          const original = originals.get(detalle_guia_id ?? 0);
          if (editing && line.detalleGuiaId && !original) {
            throw new ActionError({ code: 'BAD_REQUEST', message: 'El producto no pertenece a la guía indicada.' });
          }
          if (!productsById.has(producto_id) && original?.producto_id !== producto_id) {
            throw new ActionError({ code: 'BAD_REQUEST', message: 'Hay un producto no disponible.' });
          }
          const locked = Boolean(original?.liquidaciones_activas.length);
          const precio = locked ? line.precio : withProductPrice(line, productsById).precio;
          if ((!guidePrice.test(precio) || !validRate(line.tasa)) && !locked) {
            throw new ActionError({ code: 'BAD_REQUEST', message: completeLine });
          }
          return {
            detalle_guia_id, producto_id, cantidad: decimal(line.cantidad),
            precio: precio === '' ? null : decimal(precio),
            porcentaje_cobro: line.tasa === '' ? null : decimal(line.tasa),
          };
        });
        const saved = await api<Guide>(locals, editing ? `/guias/${id}` : '/guias', {
          method: editing ? 'PUT' : 'POST',
          json: {
            numero_guia: draft.numero.trim(), fecha: draft.fecha, agencia_id: Number(draft.agencia),
            estado: editing ? draft.estado : undefined,
            observacion: editing ? draft.notas : draft.notas.trim() || null,
            detalles,
          },
        });
        return { href: `/guias/${saved.id}` };
      } catch (error) {
        throwActionError(error);
      }
    },
  });
}

export const a3Actions = {
  ...cobranzaActions,
  ...inventarioActions,
  ...liquidacionActions,
  crearGuia: guideFormAction(false),
  editarGuia: guideFormAction(true),
  cambiarEstadoGuia: defineAction({
    accept: 'form',
    input: z.object({}),
    async handler(_, { locals, routePattern, params }) {
      const id = recordId(params.id);
      const reactivating = routePattern === '/guias/[id]/reactivar';
      if (!locals.user || !id || (!reactivating && routePattern !== '/guias/[id]/anular')) {
        throw new ActionError({ code: 'NOT_FOUND' });
      }
      try {
        await api(locals, reactivating ? `/guias/${id}/reactivar` : `/guias/${id}`, {
          method: reactivating ? 'PATCH' : 'DELETE',
        });
      } catch (error) {
        throwActionError(error);
      }
      return { href: `/guias/${id}` };
    },
  }),
};
