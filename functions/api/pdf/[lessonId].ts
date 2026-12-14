import { json } from '../../lib/http.ts';
import { getSession } from '../../lib/session.ts';
import type { Env } from '../../lib/types.ts';

export const onRequestGet: PagesFunction<Env> = async ({ request, env, params }) => {
  const session = await getSession(env, request);
  if (!session) {
    return json({ error: 'Tenés que iniciar sesión para descargar materiales.' }, 401);
  }

  const lessonId = typeof params.lessonId === 'string' ? params.lessonId.trim() : '';
  if (!lessonId) {
    return json({ error: 'Clase inválida.' }, 400);
  }

  const lesson = await env.DB.prepare(
    `SELECT l.id, l.pdf_key, l.pdf_nombre, m.course_id
     FROM lessons l
     INNER JOIN modules m ON m.id = l.module_id
     WHERE l.id = ?`
  )
    .bind(lessonId)
    .first<{ id: string; pdf_key: string; pdf_nombre: string; course_id: string }>();

  if (!lesson) {
    return json({ error: 'Clase no encontrada.' }, 404);
  }

  const enrollment = await env.DB.prepare(
    'SELECT estado FROM enrollments WHERE user_id = ? AND course_id = ?'
  )
    .bind(session.user.id, lesson.course_id)
    .first<{ estado: string }>();

  if (session.user.rol !== 'admin' && enrollment?.estado !== 'active') {
    return json({ error: 'No tenés inscripción activa para descargar este material.' }, 403);
  }

  if (!lesson.pdf_key) {
    return json({ error: 'Esta clase no tiene material PDF adjunto.' }, 404);
  }

  const object = await env.BUCKET.get(lesson.pdf_key);
  if (!object) {
    return json({ error: 'No se encontró el archivo en el almacenamiento privado.' }, 404);
  }

  const safeFilename = (lesson.pdf_nombre || 'material-clase.pdf').replace(/[^a-zA-Z0-9._ -]/g, '_');

  const headers = new Headers();
  headers.set('Content-Type', object.httpMetadata?.contentType || 'application/pdf');
  headers.set('Content-Disposition', `attachment; filename="${safeFilename}"`);
  headers.set('Cache-Control', 'private, no-store');
  headers.set('X-Content-Type-Options', 'nosniff');

  return new Response(object.body, { status: 200, headers });
};
