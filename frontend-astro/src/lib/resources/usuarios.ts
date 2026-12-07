import { api, ApiError } from '../api';

export interface Usuario {
  id: number;
  nombre: string;
  username: string;
  rol: 'ADMIN' | 'OPERADOR';
  activo: boolean;
}

export async function listarUsuarios(locals: App.Locals, q = '') {
  const usuarios = await api<Usuario[]>(locals, '/usuarios');
  if (!q) return usuarios;

  const query = q.toLocaleLowerCase('es-PE');
  return usuarios.filter(({ nombre, username }) =>
    nombre.toLocaleLowerCase('es-PE').includes(query) || username.toLocaleLowerCase('es-PE').includes(query));
}

export async function obtenerUsuario(locals: App.Locals, id: number) {
  const usuarios = await listarUsuarios(locals);
  const usuario = usuarios.find((item) => item.id === id);
  if (!usuario) throw new ApiError(404, 'Usuario no disponible.');
  return usuario;
}
