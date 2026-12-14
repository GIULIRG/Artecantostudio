import { requireAdmin } from '../../lib/admin-auth.ts';
import { logAudit } from '../../lib/audit.ts';
import { json, readJsonBody, sanitizeText } from '../../lib/http.ts';
import { DEFAULT_COURSE_ID, type Env } from '../../lib/types.ts';

export const onRequestPut: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAdmin(env, request);
  if (auth instanceof Response) return auth;

  const body = await readJsonBody<{
    titulo?: string;
    descripcion?: string;
    precio?: number;
    publicado?: boolean;
  }>(request);

  if (!body) {
    return json({ error: 'Datos inválidos.' }, 400);
  }

  const titulo = sanitizeText(body.titulo, 140);
  const descripcion = sanitizeText(body.descripcion, 600);
  const precio = Math.round(Number(body.precio));
  const publicado = body.publicado ? 1 : 0;

  if (!titulo) {
    return json({ error: 'El título del curso es obligatorio.' }, 400);
  }
  if (!Number.isFinite(precio) || precio < 0) {
    return json({ error: 'El precio debe ser un número válido mayor o igual a 0.' }, 400);
  }

  await env.DB.prepare(
    `UPDATE courses
     SET titulo = ?, descripcion = ?, precio = ?, publicado = ?, actualizado = ?
     WHERE id = ?`
  )
    .bind(titulo, descripcion, precio, publicado, new Date().toISOString(), DEFAULT_COURSE_ID)
    .run();

  await logAudit(env, request, {
    userId: auth.user.id,
    actorEmail: auth.user.email,
    action: 'admin.course_updated',
    details: `precio=${precio} publicado=${publicado}`,
  });

  return json({ ok: true });
};
