import { hashPassword } from '../../lib/crypto.ts';
import { getClientIp, isValidEmail, json, normalizeEmail, readJsonBody, sanitizeText } from '../../lib/http.ts';
import { checkRateLimit } from '../../lib/rate-limit.ts';
import { createSession } from '../../lib/session.ts';
import { verifyTurnstile } from '../../lib/turnstile.ts';
import type { Env } from '../../lib/types.ts';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const ip = getClientIp(request);
  const ipLimit = await checkRateLimit(env, `register:ip:${ip}`, 10, 900);
  if (!ipLimit.allowed) {
    return json({ error: 'Demasiados intentos. Esperá unos minutos e intentá nuevamente.' }, 429);
  }

  const body = await readJsonBody<{
    nombre?: string;
    email?: string;
    password?: string;
    turnstileToken?: string;
  }>(request);

  if (!body) {
    return json({ error: 'Datos inválidos.' }, 400);
  }

  const turnstileOk = await verifyTurnstile(env, body.turnstileToken, ip);
  if (!turnstileOk) {
    return json({ error: 'No pudimos verificar que seas una persona. Completá la verificación e intentá de nuevo.' }, 400);
  }

  const nombre = sanitizeText(body.nombre, 100);
  const email = normalizeEmail(body.email);
  const password = typeof body.password === 'string' ? body.password : '';

  if (nombre.length < 2) {
    return json({ error: 'Ingresá tu nombre completo.' }, 400);
  }
  if (!isValidEmail(email)) {
    return json({ error: 'Ingresá un correo electrónico válido.' }, 400);
  }
  if (password.length < 8 || password.length > 128) {
    return json({ error: 'La contraseña debe tener al menos 8 caracteres.' }, 400);
  }

  const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first<{ id: string }>();
  if (existing) {
    return json({ error: 'Ya existe una cuenta registrada con ese correo. Probá iniciar sesión.' }, 409);
  }

  const userId = crypto.randomUUID();
  const { hash, salt } = await hashPassword(password);

  await env.DB.prepare(
    'INSERT INTO users (id, email, nombre, password_hash, salt, rol) VALUES (?, ?, ?, ?, ?, ?)'
  )
    .bind(userId, email, nombre, hash, salt, 'student')
    .run();

  const { cookie, csrfToken } = await createSession(env, userId, request.url);

  return json(
    {
      ok: true,
      user: { id: userId, email, nombre, rol: 'student' },
      csrfToken,
    },
    201,
    { 'Set-Cookie': cookie }
  );
};
