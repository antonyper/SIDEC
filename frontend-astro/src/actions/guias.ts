import { ActionError, defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { recordId, throwActionError } from '../lib/a3';
import { api } from '../lib/api';
import {
  decimal, guidePrice, guideQuantity, guideRate, maxGuideLines, newGuideLine, readGuideDraft,
  withProductPrice, type Agency, type Guide, type Product,
} from '../lib/resources/guias';
import { cobranzaActions } from './cobranzas';
import { inventarioActions } from './inventario';

const validRate = (value: string) => guideRate.test(value) && decimal(value) <= 100;

const guideInput = z.instanceof(FormData).transform((form) => ({
  ...readGuideDraft(form),
  intent: String(form.get('intent') ?? 'guardar'),
})).pipe(z.object({
  numero: z.string(),
  fecha: z.string(),
  agencia: z.string(),
  tasaSugerida: z.string(),
  notas: z.string(),
  busqueda: z.string().max(80, 'Introduce como máximo 80 caracteres.'),
  filtro: z.string().max(80),
  lineas: z.array(z.object({
    producto: z.string(), cantidad: z.string(), precio: z.string(), tasa: z.string(),
    productoAnterior: z.string(), precioAnterior: z.string(),
  })).max(maxGuideLines, 'Una guía puede tener hasta 30 líneas de productos.'),
  intent: z.string().regex(/^(guardar|tasas|buscar|limpiar|anadir|quitar:\d{1,2})$/, 'Acción no disponible.'),
}).superRefine((draft, context) => {
  if (draft.intent !== 'guardar') return;

  function issue(path: (number | string)[], message: string) {
    context.addIssue({ code: 'custom', path, message });
  }

  // The REST sequence takes the numeric part of the latest guide number.
  if (!/^G\d{1,9}$/.test(draft.numero.trim())) {
    issue(['numero'], 'Introduce G seguida de 1 a 9 dígitos.');
  }
  if (!z.iso.date().safeParse(draft.fecha).success) issue(['fecha'], 'Elige una fecha válida.');
  if (!recordId(draft.agencia)) issue(['agencia'], 'Elige una agencia.');
  if (draft.notas.length > 500) issue(['notas'], 'Introduce como máximo 500 caracteres.');
  if (draft.lineas.length === 0) issue(['lineas'], 'Añade entre 1 y 30 productos.');

  draft.lineas.forEach((line, index) => {
    if (!recordId(line.producto)) issue(['lineas', index, 'producto'], 'Elige un producto.');
    if (!guideQuantity.test(line.cantidad) || decimal(line.cantidad) < 1) {
      issue(['lineas', index, 'cantidad'], 'Introduce una cantidad entre 1 y 999999.');
    }
    if (line.precio && !guidePrice.test(line.precio)) {
      issue(['lineas', index, 'precio'], 'Introduce un precio válido con dos decimales.');
    }
    if (!validRate(line.tasa)) issue(['lineas', index, 'tasa'], 'Introduce una tasa entre 0 y 100.');
  });
}));

export const a3Actions = {
  ...cobranzaActions,
  ...inventarioActions,
  crearGuia: defineAction({
    accept: 'form',
    input: guideInput,
    async handler({ intent, ...draft }, { locals, routePattern }) {
      if (!locals.user || routePattern !== '/guias/nueva') {
        throw new ActionError({ code: 'NOT_FOUND' });
      }

      if (intent !== 'guardar') {
        if (intent === 'anadir') {
          if (draft.lineas.length >= maxGuideLines) {
            throw new ActionError({ code: 'BAD_REQUEST', message: 'Una guía puede tener hasta 30 líneas de productos.' });
          }
          draft.lineas.push(newGuideLine(validRate(draft.tasaSugerida) ? draft.tasaSugerida : '20'));
        }
        if (intent.startsWith('quitar:')) draft.lineas.splice(Number(intent.slice(7)), 1);
        if (intent === 'limpiar') draft.busqueda = '';
        if (intent === 'limpiar' || intent === 'buscar') draft.filtro = draft.busqueda.trim();
        return { draft };
      }

      try {
        const [agencies, products] = await Promise.all([
          api<Agency[]>(locals, '/agencias', { query: { estado: 'ACTIVO' } }),
          api<Product[]>(locals, '/productos', { query: { estado: 'ACTIVO' } }),
        ]);
        if (!agencies.some((agency) => agency.id === Number(draft.agencia))) {
          throw new ActionError({ code: 'BAD_REQUEST', message: 'Agencia no disponible.' });
        }
        const productsById = new Map(products.map((product) => [product.id, product]));
        const detalles = draft.lineas.map((line) => {
          const producto_id = Number(line.producto);
          if (!productsById.has(producto_id)) {
            throw new ActionError({ code: 'BAD_REQUEST', message: 'Hay un producto no disponible.' });
          }
          const { precio } = withProductPrice(line, productsById);
          if (!guidePrice.test(precio)) {
            throw new ActionError({ code: 'BAD_REQUEST', message: 'Introduce un precio válido con dos decimales.' });
          }
          return { producto_id, cantidad: decimal(line.cantidad), precio: decimal(precio), porcentaje_cobro: decimal(line.tasa) };
        });
        const guide = await api<Guide>(locals, '/guias', {
          method: 'POST',
          json: {
            numero_guia: draft.numero.trim(), fecha: draft.fecha, agencia_id: Number(draft.agencia),
            observacion: draft.notas.trim() || null, detalles,
          },
        });
        return { href: `/guias/${guide.id}` };
      } catch (error) {
        throwActionError(error);
      }
    },
  }),
};
