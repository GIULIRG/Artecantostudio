import { logAudit } from '../../lib/audit.ts';
import { sha256Hex } from '../../lib/crypto.ts';
import { json, readJsonBody } from '../../lib/http.ts';
import type { Env } from '../../lib/types.ts';

async function processVerification(env: Env, request: Request, rawToken: string): Promise<Response> {
  if (!rawToken || rawToken.length < 32) {
    return json({ error: 'El enlace de verificación es inválido o venció.' }, 400);
  }

  const tokenHash = await sha256Hex(rawToken);
  const row = await env.DB.prepare(
    `SELECT ev.id, ev.user_id, ev.expira, ev.usado, u.email
     FROM email_verifications ev
     INNER JOIN users u ON u.id = ev.user_id
     WHERE ev.token_hash = ?`
  )
    .bind(tokenHash)
    .first<{ id: string; user_id: string; expira: string; usado: number; email: string }>();

  if (!row || row.usado === 1 || Date.parse(row.expira) <= Date.now()) {
    return json({ error: 'El enlace de verificación ya fue usado o venció. Pedí uno nuevo desde tu cuenta.' }, 400);
  }

  await env.DB.prepare('UPDATE users SET email_verified = 1 WHERE id = ?').bind(row.user_id).run();
  await env.DB.prepare('UPDATE email_verifications SET usado = 1 WHERE user_id = ?').bind(row.user_id).run();

  await logAudit(env, request, {
    userId: row.user_id,
    actorEmail: row.email,
    action: 'user.email_verified',
    details: 'Correo electrónico verificado correctamente',
  });

  return json({ ok: true, message: '¡Correo verificado! Ya podés comprar e ingresar al curso.' });
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const body = await readJsonBody<{ token?: string }>(request);
  const rawToken = typeof body?.token === 'string' ? body.token.trim() : '';
  return processVerification(env, request, rawToken);
};
