import type { Env } from './types.ts';

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

/**
 * Contador persistido en D1 por clave (IP y/o mail) para frenar fuerza bruta
 * en login y recuperación de contraseña.
 */
export async function checkRateLimit(
  env: Env,
  key: string,
  maxAttempts: number,
  windowSeconds: number,
  blockSeconds = windowSeconds
): Promise<RateLimitResult> {
  const nowSec = Math.floor(Date.now() / 1000);

  const row = await env.DB.prepare('SELECT count, window_start, blocked_until FROM rate_limits WHERE key = ?')
    .bind(key)
    .first<{ count: number; window_start: number; blocked_until: number }>();

  if (row && row.blocked_until > nowSec) {
    return {
      allowed: false,
      retryAfterSeconds: row.blocked_until - nowSec,
    };
  }

  if (!row || nowSec - row.window_start >= windowSeconds) {
    await env.DB.prepare(
      `INSERT INTO rate_limits (key, count, window_start, blocked_until)
       VALUES (?, 1, ?, 0)
       ON CONFLICT(key) DO UPDATE SET count = 1, window_start = excluded.window_start, blocked_until = 0`
    )
      .bind(key, nowSec)
      .run();
    return { allowed: true, retryAfterSeconds: 0 };
  }

  const nextCount = row.count + 1;
  const blockedUntil = nextCount > maxAttempts ? nowSec + blockSeconds : 0;

  await env.DB.prepare('UPDATE rate_limits SET count = ?, blocked_until = ? WHERE key = ?')
    .bind(nextCount, blockedUntil, key)
    .run();

  if (nextCount > maxAttempts) {
    return {
      allowed: false,
      retryAfterSeconds: blockSeconds,
    };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

export async function resetRateLimit(env: Env, key: string): Promise<void> {
  await env.DB.prepare('DELETE FROM rate_limits WHERE key = ?').bind(key).run();
}
