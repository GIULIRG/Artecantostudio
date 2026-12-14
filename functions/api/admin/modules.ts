import { requireAdmin } from '../../lib/admin-auth.ts';
import { logAudit } from '../../lib/audit.ts';
import { json, readJsonBody, sanitizeText } from '../../lib/http.ts';
import { DEFAULT_COURSE_ID, type Env } from '../../lib/types.ts';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAdmin(env, request);
  if (auth instanceof Response) return auth;

  const body = await readJsonBody<{ titulo?: string; descripcion?: string; orden?: number }>(request);
  const titulo = sanitizeText(body?.titulo, 160);
  const descripcion = sanitizeText(body?.descripcion, 400);
  const orden = Math.max(1, Math.round(Number(body?.orden ?? 1)));

  if (!titulo) {
    return json({ error: 'El título del módulo es obligatorio.' }, 400);
  }

  const id = `mod-${crypto.randomUUID().slice(0, 8)}`;
  await env.DB.prepare(
    'INSERT INTO modules (id, course_id, orden, titulo, descripcion) VALUES (?, ?, ?, ?, ?)'
  )
    .bind(id, DEFAULT_COURSE_ID, orden, titulo, descripcion)
    .run();

  await logAudit(env, request, { userId: auth.user.id, actorEmail: auth.user.email, action: 'admin.module_created', details: `id=${id} titulo=${titulo}` });
  return json({ ok: true, id }, 201);
};

export const onRequestPut: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAdmin(env, request);
  if (auth instanceof Response) return auth;

  const body = await readJsonBody<{ id?: string; titulo?: string; descripcion?: string; orden?: number }>(request);
  const id = sanitizeText(body?.id, 64);
  const titulo = sanitizeText(body?.titulo, 160);
  const descripcion = sanitizeText(body?.descripcion, 400);
  const orden = Math.max(1, Math.round(Number(body?.orden ?? 1)));

  if (!id || !titulo) {
    return json({ error: 'ID y título del módulo son obligatorios.' }, 400);
  }

  await env.DB.prepare('UPDATE modules SET orden = ?, titulo = ?, descripcion = ? WHERE id = ?')
    .bind(orden, titulo, descripcion, id)
    .run();

  await logAudit(env, request, { userId: auth.user.id, actorEmail: auth.user.email, action: 'admin.module_updated', details: `id=${id}` });
  return json({ ok: true });
};

export const onRequestDelete: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAdmin(env, request);
  if (auth instanceof Response) return auth;

  const url = new URL(request.url);
  const id = sanitizeText(url.searchParams.get('id'), 64);
  if (!id) {
    return json({ error: 'Falta el ID del módulo.' }, 400);
  }

  await env.DB.prepare('DELETE FROM modules WHERE id = ?').bind(id).run();
  await logAudit(env, request, { userId: auth.user.id, actorEmail: auth.user.email, action: 'admin.module_deleted', details: `id=${id}` });
  return json({ ok: true });
};
