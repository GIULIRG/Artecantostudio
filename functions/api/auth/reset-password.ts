import { logAudit } from '../../lib/audit.ts';
import { hashPassword, sha256Hex } from '../../lib/crypto.ts';
import { sendPasswordChangedAlert } from '../../lib/email.ts';
import { json, readJsonBody } from '../../lib/http.ts';
import { validatePasswordStrength } from '../../lib/password-policy.ts';
import type { Env } from '../../lib/types.ts';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const body = await readJsonBody<{ token?: string; password?: string }>(request);
  if (!body) {
    return json({ error: 'Datos inválidos.' }, 400);
  }

  const rawToken = typeof body.token === 'string' ? body.token.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!rawToken || rawToken.length < 32) {
    return json({ error: 'El enlace de recuperación es inválido o venció.' }, 400);
  }

  const tokenHash = await sha256Hex(rawToken);
  const resetRow = await env.DB.prepare(
    `SELECT pr.id, pr.user_id, pr.expira, pr.usado, u.email, u.nombre
     FROM password_resets pr
     INNER JOIN users u ON u.id = pr.user_id
     WHERE pr.token_hash = ?`
  )
    .bind(tokenHash)
    .first<{ id: string; user_id: string; expira: string; usado: number; email: string; nombre: string }>();

  if (!resetRow || resetRow.usado === 1 || Date.parse(resetRow.expira) <= Date.now()) {
    return json({ error: 'El enlace de recuperación es inválido, ya fue usado o venció.' }, 400);
  }

  const passwordErr = validatePasswordStrength(password, resetRow.email);
  if (passwordErr) {
    return json({ error: passwordErr }, 400);
  }

  const { hash, salt } = await hashPassword(password);

  await env.DB.prepare('UPDATE users SET password_hash = ?, salt = ? WHERE id = ?')
    .bind(hash, salt, resetRow.user_id)
    .run();

  await env.DB.prepare('UPDATE password_resets SET usado = 1 WHERE id = ?').bind(resetRow.id).run();
  await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(resetRow.user_id).run();

  await sendPasswordChangedAlert(env, resetRow.email, resetRow.nombre);
  await logAudit(env, request, {
    userId: resetRow.user_id,
    actorEmail: resetRow.email,
    action: 'auth.password_changed',
    details: 'Contraseña cambiada mediante enlace de recuperación',
  });

  return json({ ok: true, message: 'Contraseña actualizada. Ya podés iniciar sesión.' });
};
