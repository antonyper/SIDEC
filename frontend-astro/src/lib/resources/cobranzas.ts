export const collectionStatuses = ['PENDIENTE', 'COBRADO', 'ANULADA'] as const;

export const collectionSorts = {
  recent: 'Más recientes primero',
  oldest: 'Más antiguos primero',
  'pending-high': 'Mayor saldo pendiente',
  'pending-low': 'Menor saldo pendiente',
} as const;

export interface Collection {
  id: number;
  liquidacion_id: number;
  agencia_nombre: string | null;
  monto: string;
  monto_pagado: string;
  monto_pendiente: string;
  estado: (typeof collectionStatuses)[number];
}

export function sortCollections(a: Collection, b: Collection, sort: keyof typeof collectionSorts): number {
  const recent = b.id - a.id;
  const pending = Number(a.monto_pendiente) - Number(b.monto_pendiente);
  if (sort === 'oldest') return -recent;
  if (sort === 'pending-high') return -pending || recent;
  if (sort === 'pending-low') return pending || recent;
  return recent;
}
