import type { APIRoute } from 'astro';
import { recordId } from '../../../lib/a3';
import { downloadPdf } from '../../../lib/resources/pdf';

export const GET: APIRoute = ({ locals, params, request }) => {
  const id = recordId(params.id);
  if (!id) return new Response(null, { status: 404 });
  return downloadPdf(locals.token!, `/liquidaciones/${id}/pdf`, request.signal);
};
