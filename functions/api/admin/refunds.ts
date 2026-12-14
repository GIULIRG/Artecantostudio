import { requireAdmin } from '../../lib/admin-auth.ts';
import { logAudit } from '../../lib/audit.ts';
import { json, readJsonBody, sanitizeText } from '../../lib/http.ts';
import { DEFAULT_COURSE_ID, type Env } from '../../lib/types.ts';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAdmin(env, request);
  if (auth instanceof Response) return auth;

  const body = await readJsonBody<{ refundId?: string; revokeAccess?: boolean }>(request);
  const refundId = sanitizeText(body?.refundId, 64);
  const revokeAccess = body?.revokeAccess !== false;

  if (!refundId) {
    return json({ error: 'Falta el ID de la solicitud.' }, 400);
  }

  const refund = await env.DB.prepare('SELECT id, codigo, email, estado FROM refunds WHERE id = ?')
    .bind(refundId)
    .first<{ id: string; codigo: string; email: string; estado: string }>();

  if (!refund) {
    return json({ error: 'Solicitud no encontrada.' }, 404);
  }

  const now = new Date().toISOString();
  await env.DB.prepare(
    "UPDATE refunds SET estado = 'resolved', resuelto_por = ?, resuelto_en = ? WHERE id = ?"
  )
    .bind(auth.user.email, now, refund.id)
    .run();

  let revokedUserId: string | null = null;
  if (revokeAccess) {
    const user = await env.DB.prepare('SELECT id FROM users WHERE email = ?')
      .bind(refund.email)
      .first<{ id: string }>();

    if (user) {
      revokedUserId = user.id;
      await env.DB.prepare(
        "UPDATE enrollments SET estado = 'revoked' WHERE user_id = ? AND course_id = ?"
      )
        .bind(user.id, DEFAULT_COURSE_ID)
        .run();

      await logAudit(env, request, {
        userId: auth.user.id,
        actorEmail: auth.user.email,
        action: 'enrollment.revoked',
        details: `Por arrepentimiento ${refund.codigo} (user=${user.id})`,
      });
    }
  }

  await logAudit(env, request, {
    userId: auth.user.id,
    actorEmail: auth.user.email,
    action: 'admin.refund_resolved',
    details: `codigo=${refund.codigo} email=${refund.email} revokedUser=${revokedUserId || 'ninguno'}`,
  });

  return json({ ok: true, codigo: refund.codigo, accessRevoked: Boolean(revokedUserId) });
};
