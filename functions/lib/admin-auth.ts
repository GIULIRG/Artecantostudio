import { json } from './http.ts';
import { getSession, type SessionContext } from './session.ts';
import type { Env } from './types.ts';

export async function requireAdmin(env: Env, request: Request): Promise<SessionContext | Response> {
  const session = await getSession(env, request);
  if (!session) {
    return json({ error: 'Tenés que iniciar sesión.' }, 401);
  }
  if (session.user.rol !== 'admin') {
    return json({ error: 'Acceso restringido al administrador.' }, 403);
  }
  return session;
}
