import { logAudit } from '../../lib/audit.ts';
import { hashPassword, randomTokenHex, sha256Hex } from '../../lib/crypto.ts';
import { sendEmailVerification } from '../../lib/email.ts';
import { getClientIp, getSiteUrl, isValidEmail, json, normalizeEmail, readJsonBody, sanitizeText } from '../../lib/http.ts';
import { validatePasswordStrength } from '../../lib/password-policy.ts';
import { checkRateLimit } from '../../lib/rate-limit.ts';
import { createSession } from '../../lib/session.ts';
import { verifyTurnstile } from '../../lib/turnstile.ts';
import type { Env } from '../../lib/types.ts';

const VERIFY_TTL_MS = 1000 * 60 * 60 * 24; // 24 horas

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

  const passwordErr = validatePasswordStrength(password, email);
  if (passwordErr) {
    return json({ error: passwordErr }, 400);
  }

  const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first<{ id: string }>();
  if (existing) {
    return json({ error: 'Ya existe una cuenta registrada con ese correo. Probá iniciar sesión.' }, 409);
  }

  const userId = crypto.randomUUID();
  const { hash, salt } = await hashPassword(password);

  await env.DB.prepare(
    'INSERT INTO users (id, email, nombre, password_hash, salt, rol, email_verified) VALUES (?, ?, ?, ?, ?, ?, 0)'
  )
    .bind(userId, email, nombre, hash, salt, 'student')
    .run();

  // Registrar dispositivo inicial como conocido
  const ua = sanitizeText(request.headers.get('User-Agent') || 'unknown', 240);
  const deviceHash = await sha256Hex(ua);
  await env.DB.prepare(
    'INSERT OR IGNORE INTO known_devices (id, user_id, device_hash, user_agent) VALUES (?, ?, ?, ?)'
  )
    .bind(crypto.randomUUID(), userId, deviceHash, ua)
    .run();

  // Crear token de verificación de mail (24 horas) y enviarlo con Resend
  const rawVerifyToken = randomTokenHex(32);
  const verifyTokenHash = await sha256Hex(rawVerifyToken);
  const verifyExpires = new Date(Date.now() + VERIFY_TTL_MS).toISOString();

  await env.DB.prepare(
    'INSERT INTO email_verifications (id, user_id, token_hash, expira, usado) VALUES (?, ?, ?, ?, 0)'
  )
    .bind(crypto.randomUUID(), userId, verifyTokenHash, verifyExpires)
    .run();

  const siteUrl = getSiteUrl(request, env.SITE_URL);
  const verifyUrl = `${siteUrl}/verificar-email.html?token=${encodeURIComponent(rawVerifyToken)}`;
  await sendEmailVerification(env, email, nombre, verifyUrl);

  const { cookie, csrfToken } = await createSession(env, userId, request.url);

  await logAudit(env, request, {
    userId,
    actorEmail: email,
    action: 'user.register',
    details: 'Registro nuevo (pendiente verificación de mail)',
  });

  return json(
    {
      ok: true,
      user: { id: userId, email, nombre, rol: 'student', emailVerified: false },
      csrfToken,
      message: 'Cuenta creada. Te enviamos un mail para verificar tu correo antes de comprar.',
    },
    201,
    { 'Set-Cookie': cookie }
  );
};
