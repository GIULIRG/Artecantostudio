import { logAudit } from '../../lib/audit.ts';
import { json } from '../../lib/http.ts';
import { getSession } from '../../lib/session.ts';
import type { Env } from '../../lib/types.ts';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const session = await getSession(env, request);
  if (!session) {
    return json({ error: 'Tenés que iniciar sesión para descargar tus datos.' }, 401);
  }

  const user = await env.DB.prepare(
    'SELECT id, email, nombre, rol, email_verified, creado FROM users WHERE id = ?'
  )
    .bind(session.user.id)
    .first();

  const enrollments = await env.DB.prepare(
    'SELECT course_id, estado, fecha FROM enrollments WHERE user_id = ?'
  )
    .bind(session.user.id)
    .all();

  const purchases = await env.DB.prepare(
    'SELECT id, course_id, mp_payment_id, estado, monto, moneda, terms_accepted_at, terms_version, fecha FROM purchases WHERE user_id = ? ORDER BY fecha DESC'
  )
    .bind(session.user.id)
    .all();

  const progress = await env.DB.prepare(
    `SELECT p.lesson_id, l.titulo, p.completado, p.actualizado
     FROM progress p
     LEFT JOIN lessons l ON l.id = p.lesson_id
     WHERE p.user_id = ?`
  )
    .bind(session.user.id)
    .all();

  await logAudit(env, request, {
    userId: session.user.id,
    actorEmail: session.user.email,
    action: 'user.data_exported',
    details: 'Descarga de datos personales (Ley 25.326)',
  });

  const payload = {
    exportadoEn: new Date().toISOString(),
    titular: 'Daniel Rigoli · Vocal Coach',
    ley: 'Ley 25.326 de Protección de Datos Personales (Argentina)',
    cuenta: user,
    inscripciones: enrollments.results ?? [],
    compras: purchases.results ?? [],
    progreso: progress.results ?? [],
  };

  return new Response(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': 'attachment; filename="mis-datos-daniel-rigoli.json"',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
};
