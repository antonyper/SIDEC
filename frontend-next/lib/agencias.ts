import { apiGet, apiSend, buildQuery, type ApiReader } from "./http";

export { ApiError } from "./http";

export type Estado = "ACTIVO" | "INACTIVO";

export type AgenciaListItem = {
  id: number;
  codigo: string;
  nombre: string;
  propietario: string | null;
  agente: string | null;
  telefono: string | null;
  estado: Estado;
};

export type Agencia = AgenciaListItem & {
  direccion: string | null;
  created_at: string;
  updated_at: string;
};

export type AgenciaInput = {
  nombre: string;
  propietario?: string;
  agente?: string;
  telefono?: string;
  direccion?: string;
};

export type AgenciaFiltros = {
  nombre?: string;
  propietario?: string;
  estado?: Estado;
};

export function listarAgencias(filtros: AgenciaFiltros = {}, read: ApiReader = apiGet): Promise<AgenciaListItem[]> {
  return read(`/agencias${buildQuery(filtros)}`);
}

export function obtenerAgencia(id: number, read: ApiReader = apiGet): Promise<Agencia> {
  return read(`/agencias/${id}`);
}

export function crearAgencia(data: AgenciaInput): Promise<Agencia> {
  return apiSend("POST", "/agencias", data);
}

export function actualizarAgencia(id: number, data: AgenciaInput): Promise<Agencia> {
  return apiSend("PUT", `/agencias/${id}`, data);
}

export function darDeBajaAgencia(id: number): Promise<Agencia> {
  return apiSend("PATCH", `/agencias/${id}/dar-baja`);
}

export function reactivarAgencia(id: number): Promise<Agencia> {
  return apiSend("PATCH", `/agencias/${id}/reactivar`);
}

export function eliminarAgencia(id: number): Promise<{ message: string }> {
  return apiSend("DELETE", `/agencias/${id}`);
}
