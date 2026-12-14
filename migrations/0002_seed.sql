-- ============================================================================
-- Migración 0002: Datos iniciales del Curso Online de Canto (editable desde /admin.html)
-- ============================================================================

INSERT OR IGNORE INTO courses (id, titulo, descripcion, precio, moneda, publicado)
VALUES (
  'curso-canto-online',
  'Curso Online de Canto',
  'Aprendé a tu ritmo, desde tu casa, con el método de Daniel Rigoli. Clases grabadas paso a paso: respiración, técnica vocal, afinación e interpretación.',
  49000,
  'ARS',
  0
);

INSERT OR IGNORE INTO modules (id, course_id, orden, titulo, descripcion) VALUES
  ('mod-1', 'curso-canto-online', 1, 'Módulo 1 · Cuerpo, postura y respiración', 'Bases del entrenamiento funcional de la voz: cómo gestionar el aire sin tensiones.'),
  ('mod-2', 'curso-canto-online', 2, 'Módulo 2 · Técnica vocal moderna y resonancia', 'Liberación de la laringe, pasaje entre registros y proyección saludable.'),
  ('mod-3', 'curso-canto-online', 3, 'Módulo 3 · Afinación, oído y musicalidad', 'Ejercicios prácticos para entrenar la afinación, el ritmo y la precisión vocal.'),
  ('mod-4', 'curso-canto-online', 4, 'Módulo 4 · Interpretación, repertorio y escenario', 'Cómo conectar con la canción, elegir tu repertorio y cantar con seguridad.');

INSERT OR IGNORE INTO lessons (id, module_id, orden, titulo, descripcion, stream_video_id, pdf_key, pdf_nombre) VALUES
  ('les-1-1', 'mod-1', 1, 'Bienvenida y cómo organizar tu práctica', 'Cómo aprovechar el curso paso a paso y cuidar tu voz todos los días.', '', '', ''),
  ('les-1-2', 'mod-1', 2, 'Respiración costo-diafragmática aplicada al canto', 'Ejercicios guiados para controlar el flujo de aire sin rigidez.', '', '', ''),
  ('les-2-1', 'mod-2', 1, 'Calentamiento vocal funcional (10 minutos)', 'Rutina diaria segura para preparar tu instrumento antes de cantar.', '', '', ''),
  ('les-2-2', 'mod-2', 2, 'Registros vocales y puente sin quiebres', 'Cómo conectar pecho y cabeza con fluidez y sin forzar.', '', '', ''),
  ('les-3-1', 'mod-3', 1, 'Entrenamiento auditivo y afinación', 'Vocalizaciones progresivas para afinar con seguridad.', '', '', ''),
  ('les-4-1', 'mod-4', 1, 'Interpretación y presencia escénica', 'Herramientas concretas para transmitir emoción al cantar.', '', '', '');
