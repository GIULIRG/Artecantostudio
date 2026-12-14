import { json } from '../../lib/http.ts';
import { getSession } from '../../lib/session.ts';
import { signCloudflareStreamVideo, VIDEO_TOKEN_TTL_SECONDS } from '../../lib/stream.ts';
import type { Env } from '../../lib/types.ts';

export const onRequestGet: PagesFunction<Env> = async ({ request, env, params }) => {
  const session = await getSession(env, request);
  if (!session) {
    return json({ error: 'Tenés que iniciar sesión para ver esta clase.' }, 401);
  }

  const lessonId = typeof params.lessonId === 'string' ? params.lessonId.trim() : '';
  if (!lessonId) {
    return json({ error: 'Clase inválida.' }, 400);
  }

  const lesson = await env.DB.prepare(
    `SELECT l.id, l.titulo, l.stream_video_id, m.course_id
     FROM lessons l
     INNER JOIN modules m ON m.id = l.module_id
     WHERE l.id = ?`
  )
    .bind(lessonId)
    .first<{ id: string; titulo: string; stream_video_id: string; course_id: string }>();

  if (!lesson) {
    return json({ error: 'Clase no encontrada.' }, 404);
  }

  // Verificar inscripción activa (o rol admin)
  const enrollment = await env.DB.prepare(
    'SELECT estado FROM enrollments WHERE user_id = ? AND course_id = ?'
  )
    .bind(session.user.id, lesson.course_id)
    .first<{ estado: string }>();

  if (session.user.rol !== 'admin' && enrollment?.estado !== 'active') {
    return json({ error: 'No tenés inscripción activa para reproducir este video.' }, 403);
  }

  if (!lesson.stream_video_id) {
    return json({ error: 'El video de esta clase todavía no fue cargado.' }, 404);
  }

  try {
    const signed = await signCloudflareStreamVideo(env, lesson.stream_video_id, VIDEO_TOKEN_TTL_SECONDS);
    return json({
      ok: true,
      lessonId: lesson.id,
      token: signed.token,
      iframeUrl: signed.iframeUrl,
      expiresAt: signed.expiresAt,
      watermarkText: session.user.email,
    });
  } catch (err) {
    console.error('[Stream Sign Error]', err);
    return json({ error: 'El reproductor de video todavía no está configurado en Cloudflare Stream.' }, 500);
  }
};
