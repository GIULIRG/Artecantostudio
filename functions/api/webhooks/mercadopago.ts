import { logAudit } from '../../lib/audit.ts';
import { sendWelcomeCourseEmail } from '../../lib/email.ts';
import { getSiteUrl, json } from '../../lib/http.ts';
import { fetchMercadoPagoPayment, verifyMercadoPagoSignature } from '../../lib/mercadopago.ts';
import type { Env, PurchaseRow } from '../../lib/types.ts';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);

  let body: { type?: string; action?: string; data?: { id?: string | number } } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }

  const dataId =
    url.searchParams.get('data.id') ||
    url.searchParams.get('id') ||
    (body.data?.id !== undefined ? String(body.data.id) : null);

  const eventType = url.searchParams.get('type') || url.searchParams.get('topic') || body.type || '';

  // Ignoramos eventos que no sean de pago
  if (eventType && eventType !== 'payment') {
    return json({ ok: true, ignored: true });
  }

  if (!dataId) {
    return json({ error: 'Falta data.id en el webhook.' }, 400);
  }

  // 1) Validar firma HMAC x-signature con MP_WEBHOOK_SECRET
  const webhookSecret = env.MP_WEBHOOK_SECRET?.trim() || '';
  if (!webhookSecret) {
    return json({ error: 'MP_WEBHOOK_SECRET no configurado.' }, 500);
  }

  const validSig = await verifyMercadoPagoSignature({
    secret: webhookSecret,
    xSignature: request.headers.get('x-signature'),
    xRequestId: request.headers.get('x-request-id'),
    dataId,
  });

  if (!validSig) {
    return json({ error: 'Firma de webhook inválida.' }, 401);
  }

  // 2) Consultar el pago real a la API oficial de Mercado Pago
  let payment;
  try {
    payment = await fetchMercadoPagoPayment(env, dataId);
  } catch (err) {
    console.error('[Webhook MP fetch error]', err);
    return json({ error: 'No se pudo verificar el pago con Mercado Pago.' }, 502);
  }

  const paymentIdStr = String(payment.id);
  const purchaseId = payment.external_reference?.trim();
  if (!purchaseId) {
    return json({ ok: true, ignored: 'sin external_reference' });
  }

  const purchase = await env.DB.prepare(
    'SELECT id, user_id, course_id, mp_payment_id, estado, monto, moneda FROM purchases WHERE id = ?'
  )
    .bind(purchaseId)
    .first<PurchaseRow>();

  if (!purchase) {
    return json({ ok: true, ignored: 'compra no encontrada' });
  }

  // 3) Idempotencia: si ya fue aprobada (o este payment_id ya se procesó), no duplicamos nada
  if (purchase.estado === 'approved') {
    return json({ ok: true, idempotent: true });
  }

  const duplicatePayment = await env.DB.prepare(
    'SELECT id FROM purchases WHERE mp_payment_id = ? AND id != ?'
  )
    .bind(paymentIdStr, purchase.id)
    .first<{ id: string }>();

  if (duplicatePayment) {
    return json({ ok: true, idempotent: true });
  }

  const now = new Date().toISOString();

  if (payment.status === 'approved') {
    // Verificar que el monto pagado coincida exactamente con el monto guardado de D1
    const paidAmount = Math.round(Number(payment.transaction_amount));
    const expectedAmount = Math.round(Number(purchase.monto));
    if (!Number.isFinite(paidAmount) || paidAmount !== expectedAmount) {
      console.error('[Webhook MP monto no coincide]', { purchaseId, paidAmount, expectedAmount });
      await env.DB.prepare(
        "UPDATE purchases SET mp_payment_id = ?, estado = 'rejected', actualizado = ? WHERE id = ?"
      )
        .bind(paymentIdStr, now, purchase.id)
        .run();
      return json({ error: 'El monto del pago no coincide con la compra.' }, 400);
    }

    // Marcar compra aprobada y habilitar acceso al curso (upsert idempotente)
    await env.DB.prepare(
      "UPDATE purchases SET mp_payment_id = ?, estado = 'approved', actualizado = ? WHERE id = ?"
    )
      .bind(paymentIdStr, now, purchase.id)
      .run();

    await env.DB.prepare(
      `INSERT INTO enrollments (user_id, course_id, estado, fecha)
       VALUES (?, ?, 'active', ?)
       ON CONFLICT(user_id, course_id) DO UPDATE SET estado = 'active', fecha = excluded.fecha`
    )
      .bind(purchase.user_id, purchase.course_id, now)
      .run();

    // Enviar mail de bienvenida con Resend
    const user = await env.DB.prepare('SELECT email, nombre FROM users WHERE id = ?')
      .bind(purchase.user_id)
      .first<{ email: string; nombre: string }>();

    if (user) {
      const siteUrl = getSiteUrl(request, env.SITE_URL);
      await sendWelcomeCourseEmail(env, user.email, user.nombre, siteUrl);
    }

    await logAudit(env, request, {
      userId: purchase.user_id,
      actorEmail: user?.email || '',
      action: 'purchase.approved',
      details: `purchase=${purchase.id} mp_payment_id=${paymentIdStr} monto=${paidAmount}`,
    });

    return json({ ok: true, status: 'approved' });
  }

  if (payment.status === 'rejected' || payment.status === 'cancelled' || payment.status === 'refunded') {
    const mappedStatus = payment.status === 'cancelled' ? 'cancelled' : 'rejected';
    await env.DB.prepare(
      'UPDATE purchases SET mp_payment_id = ?, estado = ?, actualizado = ? WHERE id = ?'
    )
      .bind(paymentIdStr, mappedStatus, now, purchase.id)
      .run();
    await logAudit(env, request, {
      userId: purchase.user_id,
      action: `purchase.${mappedStatus}`,
      details: `purchase=${purchase.id} mp_payment_id=${paymentIdStr}`,
    });
    return json({ ok: true, status: mappedStatus });
  }

  // pending / in_process: mantenemos pendiente
  await env.DB.prepare(
    "UPDATE purchases SET mp_payment_id = COALESCE(mp_payment_id, ?), estado = 'pending', actualizado = ? WHERE id = ?"
  )
    .bind(paymentIdStr, now, purchase.id)
    .run();

  return json({ ok: true, status: 'pending' });
};
