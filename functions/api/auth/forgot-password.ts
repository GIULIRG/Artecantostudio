import { randomTokenHex, sha256Hex } from '../../lib/crypto.ts';
import { sendPasswordResetEmail } from '../../lib/email.ts';
import { getClientIp, getSiteUrl, isValidEmail, json, normalizeEmail, readJsonBody } from '../../lib/http.ts';
import { checkRateLimit } from '../../lib/rate-limit.ts';
import { verifyTurnstile } from '../../lib/turnstile.ts';
import type { Env } from '../../lib/types.ts';

const RESET_TTL_MS = 1000 * 60 * 30; // 30 minutos
const GENERIC_OK_MSG =
  'Si el correo está registrado, te enviamos un enlace para restablecer tu contraseña. Revisá tu bandeja de entrada y spam.';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const ip = getClientIp(request);
  const body = await readJsonBody<{ email?: string; turnstileToken?: string }>(request);

  if (!body) {
    return json({ error: 'Ingresá tu correo electrónico.' }, 400);
  }

  const email = normalizeEmail(body.email);

  const ipLimit = await checkRateLimit(env, `reset:ip:${ip}`, 5, 900);
  if (!ipLimit.allowed) {
    return json({ error: 'Demasiados intentos. Esperá unos minutos e intentá de nuevo.' }, 429);
  }

  if (email) {
    const emailLimit = await checkRateLimit(env, `reset:email:${email}`, 3, 900);
    if (!emailLimit.allowed) {
      return json({ error: 'Ya enviamos un enlace recientemente. Revisá tu correo o esperá unos minutos.' }, 429);
    }
  }

  const turnstileOk = await verifyTurnstile(env, body.turnstileToken, ip);
  if (!turnstileOk) {
    return json({ error: 'Completá la verificación de seguridad e intentá nuevamente.' }, 400);
  }

  if (!isValidEmail(email)) {
    return json({ ok: true, message: GENERIC_OK_MSG });
  }

  const user = await env.DB.prepare('SELECT id, email, nombre FROM users WHERE email = ?')
    .bind(email)
    .first<{ id: string; email: string; nombre: string }>();

  if (user) {
    const rawToken = randomTokenHex(32);
    const tokenHash = await sha256Hex(rawToken);
    const expiresAt = new Date(Date.now() + RESET_TTL_MS).toISOString();

    // Invalidamos tokens previos sin usar del mismo usuario
    await env.DB.prepare('UPDATE password_resets SET usado = 1 WHERE user_id = ? AND usado = 0')
      .bind(user.id)
      .run();

    await env.DB.prepare(
      'INSERT INTO password_resets (id, user_id, token_hash, expira, usado) VALUES (?, ?, ?, ?, 0)'
    )
      .bind(crypto.randomUUID(), user.id, tokenHash, expiresAt)
      .run();

    const siteUrl = getSiteUrl(request, env.SITE_URL);
    const resetUrl = `${siteUrl}/nueva-clave.html?token=${encodeURIComponent(rawToken)}`;
    await sendPasswordResetEmail(env, user.email, user.nombre, resetUrl);
  }

  return json({ ok: true, message: GENERIC_OK_MSG });
};
