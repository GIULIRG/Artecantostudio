import { logAudit } from '../../lib/audit.ts';
import { sha256Hex, verifyPassword } from '../../lib/crypto.ts';
import { sendNewDeviceLoginAlert } from '../../lib/email.ts';
import { getClientIp, isValidEmail, json, normalizeEmail, readJsonBody, sanitizeText } from '../../lib/http.ts';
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
    'SELECT id, email, nombre, password_hash, salt, rol, email_verified, deleted_at FROM users WHERE email = ?'
  )
    .bind(email)
    .first<UserRow>();

  if (!user || user.deleted_at) {
    await logAudit(env, request, { actorEmail: email, action: 'auth.login_failed', details: 'Usuario inexistente o eliminado' });
    return json({ error: GENERIC_AUTH_ERROR }, 401);
  }

  const valid = await verifyPassword(password, user.password_hash, user.salt);
  if (!valid) {
    await logAudit(env, request, { userId: user.id, actorEmail: email, action: 'auth.login_failed', details: 'Contraseña incorrecta' });
    return json({ error: GENERIC_AUTH_ERROR }, 401);
  }

  await resetRateLimit(env, `login:email:${email}`);
  const { cookie, csrfToken } = await createSession(env, user.id, request.url);

  // Detectar si es un dispositivo nuevo y enviar aviso por mail
  const ua = sanitizeText(request.headers.get('User-Agent') || 'unknown', 240);
  const deviceHash = await sha256Hex(ua);
  const known = await env.DB.prepare(
    'SELECT id FROM known_devices WHERE user_id = ? AND device_hash = ?'
  )
    .bind(user.id, deviceHash)
    .first<{ id: string }>();

  const now = new Date().toISOString();
  if (!known) {
    const anyPriorDevice = await env.DB.prepare('SELECT id FROM known_devices WHERE user_id = ? LIMIT 1')
      .bind(user.id)
      .first<{ id: string }>();

    await env.DB.prepare(
      'INSERT OR IGNORE INTO known_devices (id, user_id, device_hash, user_agent, first_seen, last_seen) VALUES (?, ?, ?, ?, ?, ?)'
    )
      .bind(crypto.randomUUID(), user.id, deviceHash, ua, now, now)
      .run();

    if (anyPriorDevice) {
      await sendNewDeviceLoginAlert(env, user.email, user.nombre, ua, ip);
    }
  } else {
    await env.DB.prepare('UPDATE known_devices SET last_seen = ? WHERE id = ?').bind(now, known.id).run();
  }

  await logAudit(env, request, {
    userId: user.id,
    actorEmail: user.email,
    action: 'auth.login',
    details: known ? 'Dispositivo conocido' : 'Dispositivo nuevo',
  });

  return json(
    {
      ok: true,
      user: {
        id: user.id,
        email: user.email,
        nombre: user.nombre,
        rol: user.rol,
        emailVerified: user.email_verified === 1 || user.rol === 'admin',
      },
      csrfToken,
    },
    200,
    { 'Set-Cookie': cookie }
  );
};
