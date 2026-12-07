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
