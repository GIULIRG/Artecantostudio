import { json } from '../../lib/http.ts';
import { DEFAULT_COURSE_ID, type CourseRow, type Env, type ModuleRow } from '../../lib/types.ts';

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  const course = await env.DB.prepare(
    'SELECT id, titulo, descripcion, precio, moneda, publicado, actualizado FROM courses WHERE id = ?'
  )
    .bind(DEFAULT_COURSE_ID)
    .first<CourseRow>();

  if (!course) {
    return json({ error: 'Curso no encontrado.' }, 404);
  }

  const modulesRes = await env.DB.prepare(
    'SELECT id, course_id, orden, titulo, descripcion FROM modules WHERE course_id = ? ORDER BY orden ASC'
  )
    .bind(course.id)
    .all<ModuleRow>();

  // Nunca exponemos stream_video_id ni pdf_key en la API pública
  const lessonsRes = await env.DB.prepare(
    `SELECT l.id, l.module_id, l.orden, l.titulo, l.descripcion,
            CASE WHEN l.pdf_key != '' THEN 1 ELSE 0 END AS tiene_pdf
     FROM lessons l
     INNER JOIN modules m ON m.id = l.module_id
     WHERE m.course_id = ?
     ORDER BY l.orden ASC`
  )
    .bind(course.id)
    .all<{
      id: string;
      module_id: string;
      orden: number;
      titulo: string;
      descripcion: string;
      tiene_pdf: number;
    }>();

  const lessonsByModule = new Map<string, Array<{ id: string; orden: number; titulo: string; descripcion: string; tienePdf: boolean }>>();
  for (const lesson of lessonsRes.results ?? []) {
    const arr = lessonsByModule.get(lesson.module_id) ?? [];
    arr.push({
      id: lesson.id,
      orden: lesson.orden,
      titulo: lesson.titulo,
      descripcion: lesson.descripcion,
      tienePdf: lesson.tiene_pdf === 1,
    });
    lessonsByModule.set(lesson.module_id, arr);
  }

  const modules = (modulesRes.results ?? []).map((mod) => ({
    id: mod.id,
    orden: mod.orden,
    titulo: mod.titulo,
    descripcion: mod.descripcion,
    lessons: lessonsByModule.get(mod.id) ?? [],
  }));

  return json({
    course: {
      id: course.id,
      titulo: course.titulo,
      descripcion: course.descripcion,
      precio: course.precio,
      moneda: course.moneda,
      publicado: course.publicado === 1,
    },
    modules,
  });
};
