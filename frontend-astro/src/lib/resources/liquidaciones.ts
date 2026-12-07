export interface LiquidationRow {
  id: number;
  fecha: string;
  guia_id: number;
  estado: 'LIQUIDADO' | 'ANULADA';
  observacion: string | null;
}

export interface Liquidation extends LiquidationRow {
  detalles: {
    id: number;
    detalle_guia_id: number | null;
    cantidad_vendida: number;
    cantidad_devuelta: number;
    total: string;
  }[];
}

export interface LiquidableLine {
  detalle_guia_id: number;
  producto: string;
  cantidad: number;
  precio: number | string;
  porcentaje_cobro: number | string;
  precio_a_liquidar: number | string;
}

export interface LiquidableGuide {
  guia_id: number;
  numero_guia: string;
  agencia: string;
  detalles: LiquidableLine[];
}

export interface LiquidationDraftLine {
  id: string;
  devuelta: string;
  tasa: string;
  precio: string;
  tasaAnterior: string;
  precioAnterior: string;
}

export function readLiquidationDraft(form: FormData) {
  const returned = form.getAll('devuelta');
  const rates = form.getAll('tasa');
  const prices = form.getAll('precio');
  const previousRates = form.getAll('tasaAnterior');
  const previousPrices = form.getAll('precioAnterior');

  return {
    guia_id: String(form.get('guia_id') ?? ''),
    fecha: String(form.get('fecha') ?? ''),
    observacion: String(form.get('observacion') ?? ''),
    pago_a_cuenta: String(form.get('pago_a_cuenta') ?? ''),
    lineas: form.getAll('detalle_guia_id').map((id, index): LiquidationDraftLine => ({
      id: String(id), devuelta: String(returned[index] ?? ''),
      tasa: String(rates[index] ?? ''), precio: String(prices[index] ?? ''),
      tasaAnterior: String(previousRates[index] ?? ''), precioAnterior: String(previousPrices[index] ?? ''),
    })),
  };
}

export function liquidationPrice(publicPrice: number, rate: number): string {
  return (publicPrice * rate / 100).toFixed(2);
}

export function withLiquidationPrice(draft: LiquidationDraftLine, line: LiquidableLine): LiquidationDraftLine {
  // A native submit can carry a new rate, a manually entered price, or both.
  if (draft.tasa !== draft.tasaAnterior && draft.precio === draft.precioAnterior) {
    const rate = Number(draft.tasa);
    if (Number.isFinite(rate)) return { ...draft, precio: liquidationPrice(Number(line.precio), rate) };
  }
  return draft;
}

export function liquidationAmounts(delivered: number, returned: number, price: number) {
  const sold = Math.max(delivered - returned, 0);
  return { sold, percent: delivered > 0 ? `${(100 * sold / delivered).toFixed(0)}%` : '—', subtotal: sold * price };
}
