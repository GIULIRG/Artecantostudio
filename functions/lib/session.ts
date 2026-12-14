import { hmacSha256Hex, randomTokenHex, sha256Hex, timingSafeEqual } from './crypto.ts';
import type { Env, PublicUser, UserRow } from './types.ts';

export const SESSION_COOKIE_NAME = 'dr_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 días
const RENEWAL_THRESHOLD_MS = 1000 * 60 * 60 * 24; // renovar si pasó más de 1 día
const MAX_ACTIVE_SESSIONS_PER_USER = 2;

export interface SessionContext {
  user: PublicUser;
  sessionHash: string;
  csrfToken: string;
  renewedCookie?: string;
}

function getSessionSecret(env: Env): string {
  return env.SESSION_SECRET || 'dev-session-secret-cambiar-en-produccion';
}

export function parseCookie(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) {
      return decodeURIComponent(rest.join('='));
    }
  }
  return null;
}

export function buildSessionCookie(rawToken: string, requestUrl: string, maxAge = SESSION_TTL_SECONDS): string {
  const isHttps = new URL(requestUrl).protocol === 'https:';
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
  ];
  if (isHttps) {
    attrs.push('Secure');
  }
  return attrs.join('; ');
}

export function buildClearSessionCookie(requestUrl: string): string {
  const isHttps = new URL(requestUrl).protocol === 'https:';
  const attrs = [`${SESSION_COOKIE_NAME}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (isHttps) {
    attrs.push('Secure');
  }
  return attrs.join('; ');
}

export async function deriveCsrfToken(env: Env, sessionHash: string): Promise<string> {
  return hmacSha256Hex(getSessionSecret(env), `csrf:${sessionHash}`);
}

export async function verifyCsrfToken(env: Env, sessionHash: string, headerToken: string | null): Promise<boolean> {
  if (!headerToken) return false;
  const expected = await deriveCsrfToken(env, sessionHash);
  return timingSafeEqual(expected, headerToken.trim());
}

export async function createSession(
  env: Env,
  userId: string,
  requestUrl: string
): Promise<{ cookie: string; sessionHash: string; csrfToken: string }> {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_SECONDS * 1000).toISOString();

  // Limpiar sesiones vencidas del usuario
  await env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND expira <= ?')
    .bind(userId, now.toISOString())
    .run();

  // Limitar a 2 sesiones activas por alumno (cierra la más vieja si excede)
  const existing = await env.DB.prepare(
    'SELECT id FROM sessions WHERE user_id = ? ORDER BY creado DESC'
  )
    .bind(userId)
    .all<{ id: string }>();

  const rows = existing.results ?? [];
  if (rows.length >= MAX_ACTIVE_SESSIONS_PER_USER) {
    const toRemove = rows.slice(MAX_ACTIVE_SESSIONS_PER_USER - 1);
    for (const row of toRemove) {
      await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(row.id).run();
    }
  }

  const rawToken = randomTokenHex(32);
  const sessionHash = await sha256Hex(rawToken);

  await env.DB.prepare('INSERT INTO sessions (id, user_id, expira, creado) VALUES (?, ?, ?, ?)')
    .bind(sessionHash, userId, expiresAt, now.toISOString())
    .run();

  const csrfToken = await deriveCsrfToken(env, sessionHash);
  return {
    cookie: buildSessionCookie(rawToken, requestUrl),
    sessionHash,
    csrfToken,
  };
}

export async function getSession(env: Env, request: Request): Promise<SessionContext | null> {
  const rawToken = parseCookie(request.headers.get('Cookie'), SESSION_COOKIE_NAME);
  if (!rawToken) return null;

  const sessionHash = await sha256Hex(rawToken);
  const now = new Date();

  const row = await env.DB.prepare(
    `SELECT s.id AS session_id, s.expira, u.id, u.email, u.nombre, u.rol, u.email_verified, u.deleted_at
     FROM sessions s
     INNER JOIN users u ON u.id = s.user_id
     WHERE s.id = ?`
  )
    .bind(sessionHash)
    .first<{
      session_id: string;
      expira: string;
      id: string;
      email: string;
      nombre: string;
      rol: UserRow['rol'];
      email_verified: number;
      deleted_at: string | null;
    }>();

  if (!row || row.deleted_at) return null;

  const expiresMs = Date.parse(row.expira);
  if (Number.isNaN(expiresMs) || expiresMs <= now.getTime()) {
    await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(sessionHash).run();
    return null;
  }

  // Renovación deslizante si queda menos de 29 días
  let renewedCookie: string | undefined;
  const remainingMs = expiresMs - now.getTime();
  if (remainingMs < SESSION_TTL_SECONDS * 1000 - RENEWAL_THRESHOLD_MS) {
    const nextExpires = new Date(now.getTime() + SESSION_TTL_SECONDS * 1000).toISOString();
    await env.DB.prepare('UPDATE sessions SET expira = ? WHERE id = ?').bind(nextExpires, sessionHash).run();
    renewedCookie = buildSessionCookie(rawToken, request.url);
  }

  const csrfToken = await deriveCsrfToken(env, sessionHash);

  return {
    user: {
      id: row.id,
      email: row.email,
      nombre: row.nombre,
      rol: row.rol,
      emailVerified: row.email_verified === 1 || row.rol === 'admin',
    },
    sessionHash,
    csrfToken,
    renewedCookie,
  };
}

export async function destroySession(env: Env, request: Request): Promise<string> {
  const rawToken = parseCookie(request.headers.get('Cookie'), SESSION_COOKIE_NAME);
  if (rawToken) {
    const sessionHash = await sha256Hex(rawToken);
    await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(sessionHash).run();
  }
  return buildClearSessionCookie(request.url);
}
