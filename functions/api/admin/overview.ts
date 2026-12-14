import { requireAdmin } from '../../lib/admin-auth.ts';
import { json } from '../../lib/http.ts';
import { DEFAULT_COURSE_ID, type CourseRow, type Env, type LessonRow, type ModuleRow } from '../../lib/types.ts';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAdmin(env, request);
  if (auth instanceof Response) return auth;

  const course = await env.DB.prepare(
    'SELECT id, titulo, descripcion, precio, moneda, publicado, actualizado FROM courses WHERE id = ?'
  )
    .bind(DEFAULT_COURSE_ID)
    .first<CourseRow>();

  const modulesRes = await env.DB.prepare(
    'SELECT id, course_id, orden, titulo, descripcion FROM modules WHERE course_id = ? ORDER BY orden ASC'
  )
    .bind(DEFAULT_COURSE_ID)
    .all<ModuleRow>();

  const lessonsRes = await env.DB.prepare(
    `SELECT l.id, l.module_id, l.orden, l.titulo, l.descripcion, l.stream_video_id, l.pdf_key, l.pdf_nombre
     FROM lessons l
     INNER JOIN modules m ON m.id = l.module_id
     WHERE m.course_id = ?
     ORDER BY l.orden ASC`
  )
    .bind(DEFAULT_COURSE_ID)
    .all<LessonRow>();

  const studentsRes = await env.DB.prepare(
    `SELECT u.id, u.email, u.nombre, u.rol, u.creado,
            COALESCE(e.estado, 'none') AS enrollment_estado,
            e.fecha AS enrollment_fecha
     FROM users u
     LEFT JOIN enrollments e ON e.user_id = u.id AND e.course_id = ?
     ORDER BY u.creado DESC`
  )
    .bind(DEFAULT_COURSE_ID)
    .all();

  const purchasesRes = await env.DB.prepare(
    `SELECT p.id, p.user_id, u.email AS user_email, u.nombre AS user_nombre,
            p.mp_payment_id, p.estado, p.monto, p.moneda, p.fecha
     FROM purchases p
     INNER JOIN users u ON u.id = p.user_id
     ORDER BY p.fecha DESC
     LIMIT 100`
  ).all();

  const waitlistRes = await env.DB.prepare(
    'SELECT id, email, fecha FROM waitlist ORDER BY fecha DESC LIMIT 200'
  ).all();

  const refundsRes = await env.DB.prepare(
    'SELECT id, codigo, nombre, email, operacion, motivo, estado, resuelto_por, resuelto_en, fecha FROM refunds ORDER BY fecha DESC LIMIT 100'
  ).all();

  const auditRes = await env.DB.prepare(
    'SELECT id, actor_email, action, ip, details, fecha FROM audit_logs ORDER BY fecha DESC LIMIT 100'
  ).all();

  return json({
    user: auth.user,
    course: course
      ? {
          ...course,
          publicado: course.publicado === 1,
        }
      : null,
    modules: modulesRes.results ?? [],
    lessons: lessonsRes.results ?? [],
    students: studentsRes.results ?? [],
    purchases: purchasesRes.results ?? [],
    waitlist: waitlistRes.results ?? [],
    refunds: refundsRes.results ?? [],
    auditLogs: auditRes.results ?? [],
  });
};
