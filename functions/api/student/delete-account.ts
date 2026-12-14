import { logAudit } from '../../lib/audit.ts';
import { verifyPassword } from '../../lib/crypto.ts';
import { json, readJsonBody } from '../../lib/http.ts';
import { buildClearSessionCookie, getSession } from '../../lib/session.ts';
import type { Env, UserRow } from '../../lib/types.ts';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const session = await getSession(env, request);
  if (!session) {
    return json({ error: 'Tenés que iniciar sesión.' }, 401);
  }

  if (session.user.rol === 'admin') {
    return json({ error: 'La cuenta administradora no puede eliminarse desde este botón.' }, 400);
  }

  const body = await readJsonBody<{ password?: string; confirm?: string }>(request);
  const password = typeof body?.password === 'string' ? body.password : '';
  const confirm = typeof body?.confirm === 'string' ? body.confirm.trim().toUpperCase() : '';

  if (confirm !== 'ELIMINAR') {
    return json({ error: 'Para confirmar, escribí ELIMINAR.' }, 400);
  }

  const user = await env.DB.prepare('SELECT id, email, password_hash, salt FROM users WHERE id = ?')
    .bind(session.user.id)
    .first<UserRow>();

  if (!user) {
    return json({ error: 'Cuenta no encontrada.' }, 404);
  }

  const valid = await verifyPassword(password, user.password_hash, user.salt);
  if (!valid) {
    return json({ error: 'Contraseña incorrecta.' }, 401);
  }

  const now = new Date().toISOString();
  const anonEmail = `deleted-${crypto.randomUUID()}@anon.invalid`;

  // Borramos datos personales, sesiones, progreso, dispositivos y tokens;
  // conservamos registros de `purchases` anonimizados para cumplimiento contable/legal.
  await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id).run();
  await env.DB.prepare('DELETE FROM progress WHERE user_id = ?').bind(user.id).run();
  await env.DB.prepare('DELETE FROM password_resets WHERE user_id = ?').bind(user.id).run();
  await env.DB.prepare('DELETE FROM email_verifications WHERE user_id = ?').bind(user.id).run();
  await env.DB.prepare('DELETE FROM known_devices WHERE user_id = ?').bind(user.id).run();
  await env.DB.prepare("UPDATE enrollments SET estado = 'revoked' WHERE user_id = ?").bind(user.id).run();

  await env.DB.prepare(
    `UPDATE users
     SET email = ?, nombre = 'Cuenta eliminada', password_hash = '', salt = '', email_verified = 0, deleted_at = ?
     WHERE id = ?`
  )
    .bind(anonEmail, now, user.id)
    .run();

  await logAudit(env, request, {
    userId: user.id,
    actorEmail: anonEmail,
    action: 'user.account_deleted',
    details: 'Cuenta anonimizada por solicitud del titular (Ley 25.326); registros contables conservados sin PII',
  });

  return json(
    { ok: true, message: 'Tu cuenta y tus datos personales fueron eliminados.' },
    200,
    { 'Set-Cookie': buildClearSessionCookie(request.url) }
  );
};
