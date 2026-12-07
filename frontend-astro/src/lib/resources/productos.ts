import { api } from '../api';
import type { EstadoCatalogo } from '../a2';

export interface Producto {
  id: number;
  codigo: string;
  nombre: string;
  categoria: string | null;
  precio: number | null;
  estado: EstadoCatalogo;
}

export function listarProductos(locals: App.Locals, query?: { estado?: EstadoCatalogo }) {
  return api<Producto[]>(locals, '/productos', { query });
}

export function obtenerProducto(locals: App.Locals, id: number) {
  return api<Producto>(locals, `/productos/${id}`);
}
