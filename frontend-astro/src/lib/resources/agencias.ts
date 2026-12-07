import { api } from '../api';
import type { EstadoCatalogo } from '../a2';

export interface AgenciaListItem {
  id: number;
  codigo: string;
  nombre: string;
  propietario: string | null;
  agente: string | null;
  telefono: string | null;
  estado: EstadoCatalogo;
}

export interface Agencia extends AgenciaListItem {
  direccion: string | null;
}

export function listarAgencias(locals: App.Locals, query?: { nombre?: string; estado?: EstadoCatalogo }) {
  return api<AgenciaListItem[]>(locals, '/agencias', { query });
}

export function obtenerAgencia(locals: App.Locals, id: number) {
  return api<Agencia>(locals, `/agencias/${id}`);
}
