import { defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { estadoInput, optionalText, requiredText, requireRecord, requireRoute, statusEndpoint, writeA2 } from '../lib/a2';
import type { Agencia } from '../lib/resources/agencias';

const agenciaInput = z.object({
  nombre: requiredText(150, 'El nombre de la agencia es obligatorio.'),
  propietario: optionalText(150),
  agente: optionalText(150),
  telefono: optionalText(20),
  direccion: optionalText(250),
});

export const agenciaActions = {
  crearAgencia: defineAction({
    accept: 'form',
    input: agenciaInput,
    async handler({ nombre, propietario, agente, telefono, direccion }, context) {
      requireRoute(context, '/agencias/nueva');
      const { id } = await writeA2<Agencia>(context.locals, '/agencias', {
        method: 'POST',
        json: { nombre, propietario: propietario || null, agente: agente || null, telefono: telefono || null, direccion: direccion || null },
      });
      return { id };
    },
  }),
  editarAgencia: defineAction({
    accept: 'form',
    input: agenciaInput,
    async handler({ nombre, propietario = '', agente = '', telefono = '', direccion = '' }, context) {
      const id = requireRecord(context, '/agencias/[id]/editar');
      await writeA2<Agencia>(context.locals, `/agencias/${id}`, {
        method: 'PUT',
        json: { nombre, propietario, agente, telefono, direccion },
      });
    },
  }),
  cambiarEstadoAgencia: defineAction({
    accept: 'form',
    input: z.object({ estado: estadoInput }),
    async handler({ estado }, context) {
      const id = requireRecord(context, '/agencias/[id]/estado');
      await writeA2<Agencia>(context.locals, `/agencias/${id}/${statusEndpoint(estado)}`, { method: 'PATCH' });
    },
  }),
  eliminarAgencia: defineAction({
    accept: 'form',
    input: z.object({}),
    async handler(_, context) {
      const id = requireRecord(context, '/agencias/[id]/eliminar');
      await writeA2(context.locals, `/agencias/${id}`, { method: 'DELETE' });
    },
  }),
};
