import { requireAdmin } from '../../lib/admin-auth.ts';
import { logAudit } from '../../lib/audit.ts';
import { json, readJsonBody, sanitizeText } from '../../lib/http.ts';
import { DEFAULT_COURSE_ID, type Env } from '../../lib/types.ts';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAdmin(env, request);
  if (auth instanceof Response) return auth;

  const body = await readJsonBody<{ userId?: string; estado?: 'active' | 'revoked' }>(request);
  const userId = sanitizeText(body?.userId, 64);
  const estado = body?.estado === 'revoked' ? 'revoked' : 'active';

  if (!userId) {
    return json({ error: 'Falta el ID del alumno.' }, 400);
  }

  const userExists = await env.DB.prepare('SELECT id FROM users WHERE id = ?').bind(userId).first<{ id: string }>();
  if (!userExists) {
    return json({ error: 'Alumno no encontrado.' }, 404);
  }

  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO enrollments (user_id, course_id, estado, fecha)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id, course_id) DO UPDATE SET estado = excluded.estado, fecha = excluded.fecha`
  )
    .bind(userId, DEFAULT_COURSE_ID, estado, now)
    .run();

  await logAudit(env, request, {
    userId: auth.user.id,
    actorEmail: auth.user.email,
    action: estado === 'active' ? 'admin.enrollment_granted' : 'admin.enrollment_revoked',
    details: `targetUser=${userId}`,
  });

  return json({ ok: true, userId, estado });
};
