import { statusLabel } from '../format';

type Amount = string | number;

export interface PendingDebt {
  total_pendiente: Amount;
  items: { agencia: string; monto_pendiente: Amount }[];
}

export interface AgencyEstimates {
  total_general: Amount;
  grupos: {
    agencia_id: number;
    agencia: string;
    total_entregado: Amount;
    detalles: {
      guia_id: number;
      fecha: string;
      estado_guia: string;
      producto_id: number;
      x_estimado: Amount;
    }[];
  }[];
}

const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const states = ['EN_VENTA', 'PENDIENTE_LIQUIDACION', 'PARCIALMENTE_LIQUIDADA'] as const;
const limaOffset = new Intl.DateTimeFormat('en', { timeZone: 'America/Lima', timeZoneName: 'longOffset' });
const dayMilliseconds = 86_400_000;

function daysSince(date: string, now: number): number {
  const localDate = `${date}T00:00:00`;
  const estimate = new Date(`${localDate}-05:00`);
  const offset = limaOffset.formatToParts(estimate).find(({ type }) => type === 'timeZoneName')?.value.slice(3) ?? '-05:00';
  return Math.floor((now - Date.parse(localDate + offset)) / dayMilliseconds);
}

export function collectionDashboard(debt: PendingDebt, estimates: AgencyEstimates, now = Date.now()) {
  const overdueIds = new Set<number>();
  const byMonth = new Map<string, number>();
  const byState = new Map<string, number>();
  let overdueEstimate = 0;

  for (const group of estimates.grupos) {
    for (const line of group.detalles) {
      const amount = Number(line.x_estimado);
      if (daysSince(line.fecha, now) > 30) {
        overdueIds.add(line.guia_id);
        overdueEstimate += amount;
      }
      const month = line.fecha.slice(0, 7);
      byMonth.set(month, (byMonth.get(month) ?? 0) + amount);
      byState.set(line.estado_guia, (byState.get(line.estado_guia) ?? 0) + amount);
    }
  }

  const byDebtor = new Map<string, number>();
  for (const item of debt.items) {
    byDebtor.set(item.agencia, (byDebtor.get(item.agencia) ?? 0) + Number(item.monto_pendiente));
  }
  const total = Number(estimates.total_general);
  return {
    total,
    pendingDebt: Number(debt.total_pendiente),
    overdueCount: overdueIds.size,
    overdueEstimate,
    months: [...byMonth].sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => {
      const [year, month] = key.split('-');
      return { label: `${months[Number(month) - 1]} ${year}`, value };
    }),
    states: states.map((state) => ({
      label: statusLabel(state),
      value: byState.get(state) ?? 0,
    })).filter(({ value }) => value > 0),
    agencies: estimates.grupos.map((group) => ({
      label: group.agencia,
      guides: new Set(group.detalles.map(({ guia_id }) => guia_id)).size,
      products: new Set(group.detalles.map(({ producto_id }) => producto_id)).size,
      value: Number(group.total_entregado),
    })).sort((a, b) => b.value - a.value),
    debtors: [...byDebtor].map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value).slice(0, 10),
  };
}
