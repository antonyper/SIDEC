import { ActionError, defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { estadoInput, requiredText, requireRecord, requireRoute, statusEndpoint, writeA2 } from '../lib/a2';
import type { Usuario } from '../lib/resources/usuarios';

const passwordInput = z.string({ error: 'Introduce una contraseña válida.' })
  .max(128, { error: 'Usa como máximo 128 caracteres.' });
const usuarioInput = z.object({
  nombre: requiredText(150, 'El nombre es obligatorio.'),
  rol: z.enum(['ADMIN', 'OPERADOR'], { error: 'Elige un rol válido.' }),
});

function requireAdmin(locals: App.Locals) {
  if (locals.user?.rol !== 'ADMIN') {
    throw new ActionError({ code: 'FORBIDDEN', message: 'Se requiere acceso de administrador.' });
  }
}

export const usuarioActions = {
  crearUsuario: defineAction({
    accept: 'form',
    input: usuarioInput.extend({
      username: requiredText(50, 'El nombre de usuario es obligatorio.'),
      password: z.string({ error: 'Introduce una contraseña para el nuevo usuario.' }).min(1).pipe(passwordInput),
    }),
    async handler(json, context) {
      requireAdmin(context.locals);
      requireRoute(context, '/usuarios/nuevo');
      const { id } = await writeA2<Usuario>(context.locals, '/usuarios', { method: 'POST', json });
      return { id };
    },
  }),
  editarUsuario: defineAction({
    accept: 'form',
    input: usuarioInput.extend({ password: passwordInput.optional() }),
    async handler({ nombre, rol, password }, context) {
      requireAdmin(context.locals);
      const id = requireRecord(context, '/usuarios/[id]/editar');
      if (id === context.locals.user?.id && rol !== 'ADMIN') {
        throw new ActionError({ code: 'FORBIDDEN', message: 'No puedes quitarte tu propio rol de administrador.' });
      }
      await writeA2<Usuario>(context.locals, `/usuarios/${id}`, {
        method: 'PUT', json: { nombre, rol, password: password || undefined },
      });
    },
  }),
  cambiarEstadoUsuario: defineAction({
    accept: 'form',
    input: z.object({ estado: estadoInput }),
    async handler({ estado }, context) {
      requireAdmin(context.locals);
      const id = requireRecord(context, '/usuarios/[id]');
      if (id === context.locals.user?.id && estado === 'INACTIVO') {
        throw new ActionError({ code: 'FORBIDDEN', message: 'No puedes desactivar tu propia cuenta.' });
      }
      await writeA2<Usuario>(context.locals, `/usuarios/${id}/${statusEndpoint(estado)}`, { method: 'PATCH' });
    },
  }),
};
