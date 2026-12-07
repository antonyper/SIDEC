export const guideStatuses = [
  'EN_VENTA', 'PENDIENTE_LIQUIDACION', 'PARCIALMENTE_LIQUIDADA', 'LIQUIDADA', 'ANULADA',
] as const;

export const editableGuideStatuses = guideStatuses.filter((status) => status !== 'ANULADA');

export function canAnnulGuide(status: Guide['estado']): boolean {
  return status === 'EN_VENTA' || status === 'PENDIENTE_LIQUIDACION';
}

export function canLiquidateGuide(status: Guide['estado']): boolean {
  return canAnnulGuide(status) || status === 'PARCIALMENTE_LIQUIDADA';
}

export interface Agency {
  id: number;
  nombre: string;
  estado: 'ACTIVO' | 'INACTIVO';
}

export interface Product {
  id: number;
  codigo: string;
  nombre: string;
  categoria: string | null;
  precio: number | string | null;
  estado: 'ACTIVO' | 'INACTIVO';
}

export interface GuideLine {
  id: number;
  producto_id: number;
  cantidad: number;
  precio: number | string | null;
  porcentaje_cobro: number | string | null;
  liquidaciones_activas: { liquidacion_id: number; fecha_liquidacion: string }[];
}

export interface Guide {
  id: number;
  numero_guia: string;
  agencia_id: number;
  fecha: string;
  estado: (typeof guideStatuses)[number];
  observacion: string | null;
  detalles: GuideLine[];
}

export const maxGuideLines = 30;
export const maxGuideProducts = 120;
export const baseGuideRates = [0, 20, 50, 100];
export const guideQuantity = /^\d{1,6}$/;
export const guidePrice = /^\d{1,8}(?:[.,]\d{1,2})?$/;
export const guideRate = /^\d{1,3}(?:[.,]\d{1,2})?$/;

export interface DraftLine {
  detalleGuiaId: string;
  producto: string;
  cantidad: string;
  precio: string;
  tasa: string;
  productoAnterior: string;
  precioAnterior: string;
}

export interface GuideDraft {
  numero: string;
  fecha: string;
  agencia: string;
  estado: string;
  tasaSugerida: string;
  notas: string;
  busqueda: string;
  filtro: string;
  lineas: DraftLine[];
}

export function newGuideLine(tasa = '20'): DraftLine {
  return { detalleGuiaId: '', producto: '', cantidad: '1', precio: '', tasa, productoAnterior: '', precioAnterior: '' };
}

export function readGuideDraft(form: FormData): GuideDraft {
  const value = (name: string) => String(form.get(name) ?? '');
  const products = form.getAll('producto');
  const detailIds = form.getAll('detalle_guia_id');
  const quantities = form.getAll('cantidad');
  const prices = form.getAll('precio');
  const rates = form.getAll('tasa');
  const previousProducts = form.getAll('productoAnterior');
  const previousPrices = form.getAll('precioAnterior');
  return {
    numero: value('numero'),
    fecha: value('fecha'),
    agencia: value('agencia'),
    estado: value('estado'),
    tasaSugerida: value('tasaSugerida'),
    notas: value('notas'),
    busqueda: value('busqueda'),
    filtro: value('filtro'),
    lineas: products.map((product, index) => ({
      detalleGuiaId: String(detailIds[index] ?? ''),
      producto: String(product),
      cantidad: String(quantities[index] ?? ''),
      precio: String(prices[index] ?? ''),
      tasa: String(rates[index] ?? ''),
      productoAnterior: String(previousProducts[index] ?? ''),
      precioAnterior: String(previousPrices[index] ?? ''),
    })),
  };
}

export function withProductPrice(line: DraftLine, products: Map<number, Product>): DraftLine {
  const productPrice = products.get(Number(line.producto))?.precio;
  const changed = line.producto !== line.productoAnterior && line.precio === line.precioAnterior;
  if (!changed && line.precio !== '') return line;
  return { ...line, precio: productPrice == null ? '' : Number(productPrice).toFixed(2) };
}

export function decimal(value: string): number {
  return Number(value.replace(',', '.'));
}

export function guideTotals(product: string, quantity: string, price: string, rate: string) {
  const qty = decimal(quantity);
  const pct = decimal(rate);
  if (!product || !guideQuantity.test(quantity) || qty < 1 || !guidePrice.test(price) ||
      !guideRate.test(rate) || pct > 100) return;
  const subtotal = qty * decimal(price);
  return { subtotal, agency: subtotal * pct / 100 };
}

export function editLineAmounts(quantity: string, price: string, rate: string) {
  const subtotal = decimal(quantity) * decimal(price);
  const unit = decimal(price) * decimal(rate) / 100;
  const agency = subtotal * decimal(rate) / 100;
  const fixed = (amount: number) => Number.isFinite(amount) ? amount.toFixed(2) : '—';
  return { subtotal: fixed(subtotal), unit: fixed(unit), agency: fixed(agency), amount: Number.isFinite(agency) ? agency : 0 };
}

export function draftGuideLine(line: GuideLine): DraftLine {
  const producto = String(line.producto_id);
  const precio = line.precio == null ? '' : Number(line.precio).toFixed(2);
  return {
    detalleGuiaId: String(line.id), producto, cantidad: String(line.cantidad), precio,
    tasa: line.porcentaje_cobro == null ? '' : Number(line.porcentaje_cobro).toFixed(2),
    productoAnterior: producto, precioAnterior: precio,
  };
}
