import { json } from '../../lib/http.ts';
import { getSession } from '../../lib/session.ts';
import { DEFAULT_COURSE_ID, type CourseRow, type Env, type ModuleRow } from '../../lib/types.ts';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const session = await getSession(env, request);
  if (!session) {
    return json({ error: 'Tenés que iniciar sesión para entrar al área de alumnos.' }, 401);
  }

  const course = await env.DB.prepare(
    'SELECT id, titulo, descripcion, precio, moneda, publicado FROM courses WHERE id = ?'
  )
    .bind(DEFAULT_COURSE_ID)
    .first<CourseRow>();

  if (!course) {
    return json({ error: 'Curso no encontrado.' }, 404);
  }

  const enrollment = await env.DB.prepare(
    'SELECT estado, fecha FROM enrollments WHERE user_id = ? AND course_id = ?'
  )
    .bind(session.user.id, course.id)
    .first<{ estado: string; fecha: string }>();

  const hasAccess = session.user.rol === 'admin' || enrollment?.estado === 'active';
  if (!hasAccess) {
    return json({ error: 'Todavía no tenés acceso activo a este curso.', enrolled: false }, 403);
  }

  const modulesRes = await env.DB.prepare(
    'SELECT id, course_id, orden, titulo, descripcion FROM modules WHERE course_id = ? ORDER BY orden ASC'
  )
    .bind(course.id)
    .all<ModuleRow>();

  // Nunca devolvemos stream_video_id sin firmar ni pdf_key interno
  const lessonsRes = await env.DB.prepare(
    `SELECT l.id, l.module_id, l.orden, l.titulo, l.descripcion, l.pdf_nombre,
            CASE WHEN l.stream_video_id != '' THEN 1 ELSE 0 END AS tiene_video,
            CASE WHEN l.pdf_key != '' THEN 1 ELSE 0 END AS tiene_pdf,
            COALESCE(p.completado, 0) AS completado
     FROM lessons l
     INNER JOIN modules m ON m.id = l.module_id
     LEFT JOIN progress p ON p.lesson_id = l.id AND p.user_id = ?
     WHERE m.course_id = ?
     ORDER BY l.orden ASC`
  )
    .bind(session.user.id, course.id)
    .all<{
      id: string;
      module_id: string;
      orden: number;
      titulo: string;
      descripcion: string;
      pdf_nombre: string;
      tiene_video: number;
      tiene_pdf: number;
      completado: number;
    }>();

  let totalLessons = 0;
  let completedLessons = 0;

  const lessonsByModule = new Map<
    string,
    Array<{
      id: string;
      orden: number;
      titulo: string;
      descripcion: string;
      tieneVideo: boolean;
      tienePdf: boolean;
      pdfNombre: string;
      completado: boolean;
    }>
  >();

  for (const row of lessonsRes.results ?? []) {
    totalLessons++;
    const done = row.completado === 1;
    if (done) completedLessons++;
    const arr = lessonsByModule.get(row.module_id) ?? [];
    arr.push({
      id: row.id,
      orden: row.orden,
      titulo: row.titulo,
      descripcion: row.descripcion,
      tieneVideo: row.tiene_video === 1,
      tienePdf: row.tiene_pdf === 1,
      pdfNombre: row.pdf_nombre || 'Material descargable.pdf',
      completado: done,
    });
    lessonsByModule.set(row.module_id, arr);
  }

  const modules = (modulesRes.results ?? []).map((mod) => ({
    id: mod.id,
    orden: mod.orden,
    titulo: mod.titulo,
    descripcion: mod.descripcion,
    lessons: lessonsByModule.get(mod.id) ?? [],
  }));

  const progressPercent = totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;

  return json({
    user: session.user,
    course: {
      id: course.id,
      titulo: course.titulo,
      descripcion: course.descripcion,
    },
    progress: {
      completed: completedLessons,
      total: totalLessons,
      percent: progressPercent,
    },
    modules,
  });
};
