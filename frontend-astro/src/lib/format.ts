const pen = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' });

const labels: Readonly<Record<string, string>> = {
  ACTIVO: 'Activo',
  INACTIVO: 'Inactivo',
  PENDIENTE: 'Pendiente',
  COBRADO: 'Cobrado',
  ANULADA: 'Anulada',
  EN_VENTA: 'En venta',
  PENDIENTE_LIQUIDACION: 'Pendiente de liquidación',
  PARCIALMENTE_LIQUIDADA: 'Parcialmente liquidada',
  LIQUIDADA: 'Liquidada',
  LIQUIDADO: 'Liquidado',
  ADMIN: 'Administrador',
  OPERADOR: 'Operador',
};

export function money(value: string | number): string {
  return pen.format(Number(value));
}

export function date(value: string | null | undefined): string {
  const parts = value?.match(/^(\d{4})-(\d{2})-(\d{2})(?:T|$)/);
  return parts ? `${parts[3]}/${parts[2]}/${parts[1]}` : '—';
}

export function statusLabel(status: string): string {
  return Object.hasOwn(labels, status) ? labels[status] : status;
}
