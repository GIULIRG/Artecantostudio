import { hashPassword, sha256Hex } from '../../lib/crypto.ts';
import { json, readJsonBody } from '../../lib/http.ts';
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

  if (password.length < 8 || password.length > 128) {
    return json({ error: 'La nueva contraseña debe tener al menos 8 caracteres.' }, 400);
  }

  const tokenHash = await sha256Hex(rawToken);
  const resetRow = await env.DB.prepare(
    'SELECT id, user_id, expira, usado FROM password_resets WHERE token_hash = ?'
  )
    .bind(tokenHash)
    .first<{ id: string; user_id: string; expira: string; usado: number }>();

  if (!resetRow || resetRow.usado === 1 || Date.parse(resetRow.expira) <= Date.now()) {
    return json({ error: 'El enlace de recuperación es inválido, ya fue usado o venció.' }, 400);
  }

  const { hash, salt } = await hashPassword(password);

  await env.DB.prepare('UPDATE users SET password_hash = ?, salt = ? WHERE id = ?')
    .bind(hash, salt, resetRow.user_id)
    .run();

  // Marcar token como usado (un solo uso) y revocar todas las sesiones anteriores por seguridad
  await env.DB.prepare('UPDATE password_resets SET usado = 1 WHERE id = ?').bind(resetRow.id).run();
  await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(resetRow.user_id).run();

  return json({ ok: true, message: 'Contraseña actualizada. Ya podés iniciar sesión.' });
};
