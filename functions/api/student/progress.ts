import { json, readJsonBody } from '../../lib/http.ts';
import { getSession } from '../../lib/session.ts';
import type { Env } from '../../lib/types.ts';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const session = await getSession(env, request);
  if (!session) {
    return json({ error: 'No autenticado.' }, 401);
  }

  const body = await readJsonBody<{ lessonId?: string; completado?: boolean }>(request);
  const lessonId = typeof body?.lessonId === 'string' ? body.lessonId.trim() : '';
  const completado = body?.completado === true ? 1 : 0;

  if (!lessonId) {
    return json({ error: 'Falta el identificador de la clase.' }, 400);
  }

  // Verificar que la clase existe y que el alumno tiene acceso al curso correspondiente
  const lessonInfo = await env.DB.prepare(
    `SELECT l.id, m.course_id
     FROM lessons l
     INNER JOIN modules m ON m.id = l.module_id
     WHERE l.id = ?`
  )
    .bind(lessonId)
    .first<{ id: string; course_id: string }>();

  if (!lessonInfo) {
    return json({ error: 'Clase no encontrada.' }, 404);
  }

  const enrollment = await env.DB.prepare(
    'SELECT estado FROM enrollments WHERE user_id = ? AND course_id = ?'
  )
    .bind(session.user.id, lessonInfo.course_id)
    .first<{ estado: string }>();

  if (session.user.rol !== 'admin' && enrollment?.estado !== 'active') {
    return json({ error: 'No tenés acceso activo a este curso.' }, 403);
  }

  await env.DB.prepare(
    `INSERT INTO progress (user_id, lesson_id, completado, actualizado)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id, lesson_id) DO UPDATE SET completado = excluded.completado, actualizado = excluded.actualizado`
  )
    .bind(session.user.id, lessonId, completado, new Date().toISOString())
    .run();

  return json({ ok: true, lessonId, completado: completado === 1 });
};
