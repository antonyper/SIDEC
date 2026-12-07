export const manualMovementTypes = ['INGRESO', 'STOCK_INICIAL'] as const;

export const movementLabels = {
  INGRESO: 'Ingreso',
  STOCK_INICIAL: 'Stock inicial',
  SALIDA_GUIA: 'Salida guía',
  DEVOLUCION: 'Devolución',
} as const;

export interface InventoryRow {
  producto_id: number;
  codigo: string;
  producto: string;
  stock: string;
}

export interface Movement {
  id: number;
  tipo: keyof typeof movementLabels;
  cantidad: string;
  fecha: string;
  observacion: string | null;
  editable: boolean;
}

export function isManualMovement(movement: Movement): boolean {
  return movement.editable && (movement.tipo === 'INGRESO' || movement.tipo === 'STOCK_INICIAL');
}
