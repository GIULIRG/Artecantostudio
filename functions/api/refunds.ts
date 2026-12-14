import { logAudit } from '../lib/audit.ts';
import { randomTokenHex } from '../lib/crypto.ts';
import { sendRefundConfirmationUser, sendRefundNotificationAdmin } from '../lib/email.ts';
import { getClientIp, isValidEmail, json, normalizeEmail, readJsonBody, sanitizeText } from '../lib/http.ts';
import { checkRateLimit } from '../lib/rate-limit.ts';
import { verifyTurnstile } from '../lib/turnstile.ts';
import type { Env } from '../lib/types.ts';

function generateRefundCode(): string {
  const d = new Date();
  const ymd = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
  const suffix = randomTokenHex(3).toUpperCase();
  return `ARR-${ymd}-${suffix}`;
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const ip = getClientIp(request);
  const ipLimit = await checkRateLimit(env, `refund:ip:${ip}`, 5, 900);
  if (!ipLimit.allowed) {
    return json({ error: 'Demasiadas solicitudes desde esta conexión. Esperá unos minutos e intentá de nuevo.' }, 429);
  }

  const body = await readJsonBody<{
    nombre?: string;
    email?: string;
    operacion?: string;
    motivo?: string;
    turnstileToken?: string;
  }>(request);

  if (!body) {
    return json({ error: 'Datos inválidos.' }, 400);
  }

  const turnstileOk = await verifyTurnstile(env, body.turnstileToken, ip);
  if (!turnstileOk) {
    return json({ error: 'Completá la verificación de seguridad e intentá de nuevo.' }, 400);
  }

  const nombre = sanitizeText(body.nombre, 120);
  const email = normalizeEmail(body.email);
  const operacion = sanitizeText(body.operacion, 80);
  const motivo = sanitizeText(body.motivo, 500);

  if (nombre.length < 2) {
    return json({ error: 'Ingresá tu nombre y apellido.' }, 400);
  }
  if (!isValidEmail(email)) {
    return json({ error: 'Ingresá el correo electrónico válido con el que realizaste la compra.' }, 400);
  }

  const id = crypto.randomUUID();
  const codigo = generateRefundCode();

  await env.DB.prepare(
    `INSERT INTO refunds (id, codigo, nombre, email, operacion, motivo, estado)
     VALUES (?, ?, ?, ?, ?, ?, 'pending')`
  )
    .bind(id, codigo, nombre, email, operacion, motivo)
    .run();

  await sendRefundConfirmationUser(env, email, nombre, codigo);
  await sendRefundNotificationAdmin(env, { codigo, nombre, email, operacion, motivo });

  await logAudit(env, request, {
    actorEmail: email,
    action: 'refund.requested',
    details: `codigo=${codigo} operacion=${operacion || 'n/a'}`,
  });

  return json(
    {
      ok: true,
      codigo,
      message: `Solicitud registrada correctamente. Tu código de trámite es ${codigo}. También te enviamos esta constancia por mail.`,
    },
    201
  );
};
