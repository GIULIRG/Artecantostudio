import { randomTokenHex, sha256Hex } from '../../lib/crypto.ts';
import { sendEmailVerification } from '../../lib/email.ts';
import { getSiteUrl, json } from '../../lib/http.ts';
import { checkRateLimit } from '../../lib/rate-limit.ts';
import { getSession } from '../../lib/session.ts';
import type { Env } from '../../lib/types.ts';

const VERIFY_TTL_MS = 1000 * 60 * 60 * 24;

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const session = await getSession(env, request);
  if (!session) {
    return json({ error: 'Tenés que iniciar sesión.' }, 401);
  }

  if (session.user.emailVerified) {
    return json({ ok: true, message: 'Tu correo ya está verificado.' });
  }

  const limit = await checkRateLimit(env, `verify-resend:${session.user.id}`, 3, 900);
  if (!limit.allowed) {
    return json({ error: 'Ya te enviamos un mail hace poco. Revisá tu bandeja o spam y esperá unos minutos.' }, 429);
  }

  const rawToken = randomTokenHex(32);
  const tokenHash = await sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + VERIFY_TTL_MS).toISOString();

  await env.DB.prepare('UPDATE email_verifications SET usado = 1 WHERE user_id = ? AND usado = 0')
    .bind(session.user.id)
    .run();

  await env.DB.prepare(
    'INSERT INTO email_verifications (id, user_id, token_hash, expira, usado) VALUES (?, ?, ?, ?, 0)'
  )
    .bind(crypto.randomUUID(), session.user.id, tokenHash, expiresAt)
    .run();

  const siteUrl = getSiteUrl(request, env.SITE_URL);
  const verifyUrl = `${siteUrl}/verificar-email.html?token=${encodeURIComponent(rawToken)}`;
  await sendEmailVerification(env, session.user.email, session.user.nombre, verifyUrl);

  return json({ ok: true, message: 'Te reenviamos el mail de verificación. Revisá tu bandeja de entrada y spam.' });
};
