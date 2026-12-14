import { verifyPassword } from '../../lib/crypto.ts';
import { getClientIp, isValidEmail, json, normalizeEmail, readJsonBody } from '../../lib/http.ts';
import { checkRateLimit, resetRateLimit } from '../../lib/rate-limit.ts';
import { createSession } from '../../lib/session.ts';
import { verifyTurnstile } from '../../lib/turnstile.ts';
import type { Env, UserRow } from '../../lib/types.ts';

const GENERIC_AUTH_ERROR = 'Mail o contraseña incorrectos.';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const ip = getClientIp(request);
  const body = await readJsonBody<{
    email?: string;
    password?: string;
    turnstileToken?: string;
  }>(request);

  if (!body) {
    return json({ error: GENERIC_AUTH_ERROR }, 400);
  }

  const email = normalizeEmail(body.email);
  const password = typeof body.password === 'string' ? body.password : '';

  // Rate limiting por IP y por mail (5 intentos cada 15 minutos)
  const ipLimit = await checkRateLimit(env, `login:ip:${ip}`, 10, 900);
  if (!ipLimit.allowed) {
    return json(
      { error: 'Demasiados intentos de ingreso. Esperá unos minutos e intentá de nuevo.' },
      429,
      { 'Retry-After': String(ipLimit.retryAfterSeconds) }
    );
  }

  if (email) {
    const emailLimit = await checkRateLimit(env, `login:email:${email}`, 5, 900);
    if (!emailLimit.allowed) {
      return json(
        { error: 'Demasiados intentos fallidos. Esperá unos minutos o recuperá tu contraseña.' },
        429,
        { 'Retry-After': String(emailLimit.retryAfterSeconds) }
      );
    }
  }

  const turnstileOk = await verifyTurnstile(env, body.turnstileToken, ip);
  if (!turnstileOk) {
    return json({ error: 'Completá la verificación de seguridad e intentá de nuevo.' }, 400);
  }

  if (!isValidEmail(email) || !password) {
    return json({ error: GENERIC_AUTH_ERROR }, 401);
  }

  const user = await env.DB.prepare(
    'SELECT id, email, nombre, password_hash, salt, rol FROM users WHERE email = ?'
  )
    .bind(email)
    .first<UserRow>();

  if (!user) {
    return json({ error: GENERIC_AUTH_ERROR }, 401);
  }

  const valid = await verifyPassword(password, user.password_hash, user.salt);
  if (!valid) {
    return json({ error: GENERIC_AUTH_ERROR }, 401);
  }

  // �0xito: limpiamos contador de intentos por mail y creamos sesión (máx 2 activas)
  await resetRateLimit(env, `login:email:${email}`);
  const { cookie, csrfToken } = await createSession(env, user.id, request.url);

  return json(
    {
      ok: true,
      user: {
        id: user.id,
        email: user.email,
        nombre: user.nombre,
        rol: user.rol,
      },
      csrfToken,
    },
    200,
    { 'Set-Cookie': cookie }
  );
};
