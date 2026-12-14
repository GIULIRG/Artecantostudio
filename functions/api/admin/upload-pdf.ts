import { requireAdmin } from '../../lib/admin-auth.ts';
import { json } from '../../lib/http.ts';
import type { Env } from '../../lib/types.ts';

const MAX_PDF_BYTES = 20 * 1024 * 1024; // 20 MB

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAdmin(env, request);
  if (auth instanceof Response) return auth;

  const formData = await request.formData();
  const file = formData.get('file');

  if (!file || !(file instanceof File)) {
    return json({ error: 'Adjuntá un archivo PDF.' }, 400);
  }

  if (file.size === 0 || file.size > MAX_PDF_BYTES) {
    return json({ error: 'El PDF debe pesar menos de 20 MB.' }, 400);
  }

  const buffer = await file.arrayBuffer();
  const headerBytes = new Uint8Array(buffer.slice(0, 5));
  const magic = String.fromCharCode(...headerBytes);
  if (!magic.startsWith('%PDF-')) {
    return json({ error: 'El archivo seleccionado no es un PDF válido.' }, 400);
  }

  const originalName = (file.name || 'material.pdf').replace(/[^a-zA-Z0-9._ -]/g, '_').slice(0, 120);
  const pdfKey = `materiales/${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${originalName}`;

  await env.BUCKET.put(pdfKey, buffer, {
    httpMetadata: {
      contentType: 'application/pdf',
    },
  });

  return json({ ok: true, pdfKey, pdfNombre: originalName }, 201);
};
