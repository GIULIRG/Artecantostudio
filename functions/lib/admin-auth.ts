import { json } from './http.ts';
import { getSession, type SessionContext } from './session.ts';
import type { Env } from './types.ts';

export async function requireAdmin(env: Env, request: Request): Promise<SessionContext | Response> {
  // Capa extra con Cloudflare Access (si está habilitada en producción)
  if (env.CF_ACCESS_ENABLED === 'true') {
    const cfEmail = request.headers.get('CF-Access-Authenticated-User-Email')?.trim().toLowerCase();
    const expectedAdmin = env.ADMIN_EMAIL?.trim().toLowerCase();
    if (!cfEmail || (expectedAdmin && cfEmail !== expectedAdmin)) {
      return json({ error: 'Acceso restringido por Cloudflare Access.' }, 403);
    }
  }

  const session = await getSession(env, request);
  if (!session) {
    return json({ error: 'Tenés que iniciar sesión.' }, 401);
  }
  if (session.user.rol !== 'admin') {
    return json({ error: 'Acceso restringido al administrador.' }, 403);
  }
  return session;
}
