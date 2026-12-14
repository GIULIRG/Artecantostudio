import { getClientIp, sanitizeText } from './http.ts';
import type { Env } from './types.ts';

export async function logAudit(
  env: Env,
  request: Request | null,
  entry: {
    userId?: string | null;
    actorEmail?: string;
    action: string;
    details?: string;
  }
): Promise<void> {
  try {
    const ip = request ? getClientIp(request) : '';
    const ua = request ? sanitizeText(request.headers.get('User-Agent') || '', 240) : '';
    await env.DB.prepare(
      `INSERT INTO audit_logs (id, user_id, actor_email, action, ip, user_agent, details)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        crypto.randomUUID(),
        entry.userId ?? null,
        sanitizeText(entry.actorEmail || '', 160),
        sanitizeText(entry.action, 80),
        ip,
        ua,
        sanitizeText(entry.details || '', 400)
      )
      .run();
  } catch (err) {
    console.error('[Audit Log Error]', entry.action, err);
  }
}
