import { getClientIp, isValidEmail, json, normalizeEmail, readJsonBody } from '../lib/http.ts';
import { checkRateLimit } from '../lib/rate-limit.ts';
import type { Env } from '../lib/types.ts';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const ip = getClientIp(request);
  const limit = await checkRateLimit(env, `waitlist:ip:${ip}`, 8, 900);
  if (!limit.allowed) {
    return json({ error: 'Demasiados intentos. Intentá de nuevo en unos minutos.' }, 429);
  }

  const body = await readJsonBody<{ email?: string }>(request);
  const email = normalizeEmail(body?.email);

  if (!isValidEmail(email)) {
    return json({ error: 'Ingresá un correo electrónico válido.' }, 400);
  }

  await env.DB.prepare('INSERT OR IGNORE INTO waitlist (id, email) VALUES (?, ?)')
    .bind(crypto.randomUUID(), email)
    .run();

  return json({
    ok: true,
    message: '¡Listo! Te anotamos en la lista de espera. Apenas salga el curso te avisamos por mail.',
  });
};
