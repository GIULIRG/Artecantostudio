import { requireAdmin } from '../../lib/admin-auth.ts';
import { logAudit } from '../../lib/audit.ts';
import { json, readJsonBody, sanitizeText } from '../../lib/http.ts';
import type { Env } from '../../lib/types.ts';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAdmin(env, request);
  if (auth instanceof Response) return auth;

  const body = await readJsonBody<{
    module_id?: string;
    orden?: number;
    titulo?: string;
    descripcion?: string;
    stream_video_id?: string;
    pdf_key?: string;
    pdf_nombre?: string;
  }>(request);

  const moduleId = sanitizeText(body?.module_id, 64);
  const titulo = sanitizeText(body?.titulo, 160);
  const descripcion = sanitizeText(body?.descripcion, 600);
  const orden = Math.max(1, Math.round(Number(body?.orden ?? 1)));
  const streamVideoId = sanitizeText(body?.stream_video_id, 128);
  const pdfKey = sanitizeText(body?.pdf_key, 240);
  const pdfNombre = sanitizeText(body?.pdf_nombre, 160);

  if (!moduleId || !titulo) {
    return json({ error: 'Módulo y título de la clase son obligatorios.' }, 400);
  }

  const id = `les-${crypto.randomUUID().slice(0, 8)}`;
  await env.DB.prepare(
    `INSERT INTO lessons (id, module_id, orden, titulo, descripcion, stream_video_id, pdf_key, pdf_nombre)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(id, moduleId, orden, titulo, descripcion, streamVideoId, pdfKey, pdfNombre)
    .run();

  await logAudit(env, request, { userId: auth.user.id, actorEmail: auth.user.email, action: 'admin.lesson_created', details: `id=${id} titulo=${titulo}` });
  return json({ ok: true, id }, 201);
};

export const onRequestPut: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAdmin(env, request);
  if (auth instanceof Response) return auth;

  const body = await readJsonBody<{
    id?: string;
    module_id?: string;
    orden?: number;
    titulo?: string;
    descripcion?: string;
    stream_video_id?: string;
    pdf_key?: string;
    pdf_nombre?: string;
  }>(request);

  const id = sanitizeText(body?.id, 64);
  const moduleId = sanitizeText(body?.module_id, 64);
  const titulo = sanitizeText(body?.titulo, 160);
  const descripcion = sanitizeText(body?.descripcion, 600);
  const orden = Math.max(1, Math.round(Number(body?.orden ?? 1)));
  const streamVideoId = sanitizeText(body?.stream_video_id, 128);
  const pdfKey = sanitizeText(body?.pdf_key, 240);
  const pdfNombre = sanitizeText(body?.pdf_nombre, 160);

  if (!id || !moduleId || !titulo) {
    return json({ error: 'ID, módulo y título de la clase son obligatorios.' }, 400);
  }

  await env.DB.prepare(
    `UPDATE lessons
     SET module_id = ?, orden = ?, titulo = ?, descripcion = ?, stream_video_id = ?, pdf_key = ?, pdf_nombre = ?
     WHERE id = ?`
  )
    .bind(moduleId, orden, titulo, descripcion, streamVideoId, pdfKey, pdfNombre, id)
    .run();

  return json({ ok: true });
};

export const onRequestDelete: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAdmin(env, request);
  if (auth instanceof Response) return auth;

  const url = new URL(request.url);
  const id = sanitizeText(url.searchParams.get('id'), 64);
  if (!id) {
    return json({ error: 'Falta el ID de la clase.' }, 400);
  }

  await env.DB.prepare('DELETE FROM lessons WHERE id = ?').bind(id).run();
  await logAudit(env, request, { userId: auth.user.id, actorEmail: auth.user.email, action: 'admin.lesson_deleted', details: `id=${id}` });
  return json({ ok: true });
};
