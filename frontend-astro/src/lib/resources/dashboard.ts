import { api } from '../api';
import { listarAgencias } from './agencias';

interface CobranzaResumen {
  estado: 'PENDIENTE' | 'COBRADO' | 'ANULADA';
  monto_pendiente: string | number;
}

export async function obtenerResumen(locals: App.Locals) {
  const [agencias, guias, cobranzas] = await Promise.all([
    listarAgencias(locals),
    api<{ id: number }[]>(locals, '/guias'),
    api<CobranzaResumen[]>(locals, '/cobranzas'),
  ]);
  const pendientes = cobranzas.filter(({ estado }) => estado === 'PENDIENTE');
  const centimos = pendientes.reduce((total, { monto_pendiente }) =>
    total + Math.round(Number(monto_pendiente) * 100), 0);

  return {
    saldo: centimos / 100,
    pendientes: pendientes.length,
    agencias: agencias.length,
    guias: guias.length,
    cobranzas: cobranzas.length,
  };
}
