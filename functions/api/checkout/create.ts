import { logAudit } from '../../lib/audit.ts';
import { getSiteUrl, json, readJsonBody } from '../../lib/http.ts';
import { createCheckoutPreference } from '../../lib/mercadopago.ts';
import { getSession } from '../../lib/session.ts';
import { CURRENT_TERMS_VERSION, DEFAULT_COURSE_ID, type CourseRow, type Env } from '../../lib/types.ts';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const session = await getSession(env, request);
  if (!session) {
    return json({ error: 'Necesitás iniciar sesión para comprar el curso.' }, 401);
  }

  // Obligatorio: no se puede comprar sin verificar el mail
  if (!session.user.emailVerified) {
    return json(
      {
        error: 'Primero verificá tu correo electrónico con el enlace que te enviamos por mail.',
        needsEmailVerification: true,
      },
      403
    );
  }

  // Obligatorio: checkbox de aceptación de Términos y Política de Privacidad
  const body = await readJsonBody<{ termsAccepted?: boolean; termsVersion?: string }>(request);
  if (body?.termsAccepted !== true) {
    return json(
      { error: 'Tenés que aceptar los Términos y condiciones y la Política de privacidad antes de comprar.' },
      400
    );
  }

  const course = await env.DB.prepare(
    'SELECT id, titulo, descripcion, precio, moneda, publicado FROM courses WHERE id = ?'
  )
    .bind(DEFAULT_COURSE_ID)
    .first<CourseRow>();

  if (!course || course.publicado !== 1) {
    return json({ error: 'El curso todavía no está disponible para la compra.' }, 400);
  }

  const existingEnrollment = await env.DB.prepare(
    'SELECT estado FROM enrollments WHERE user_id = ? AND course_id = ?'
  )
    .bind(session.user.id, course.id)
    .first<{ estado: string }>();

  if (existingEnrollment?.estado === 'active') {
    return json({ error: 'Ya tenés acceso activo al curso.', alreadyEnrolled: true }, 409);
  }

  const purchaseId = crypto.randomUUID();
  const siteUrl = getSiteUrl(request, env.SITE_URL);
  const termsAcceptedAt = new Date().toISOString();
  const termsVersion = CURRENT_TERMS_VERSION;

  // Precio leído siempre de D1 + registro legal de aceptación de Términos (fecha, hora y versión)
  await env.DB.prepare(
    `INSERT INTO purchases (id, user_id, course_id, estado, monto, moneda, terms_accepted_at, terms_version)
     VALUES (?, ?, ?, 'pending', ?, ?, ?, ?)`
  )
    .bind(purchaseId, session.user.id, course.id, course.precio, course.moneda, termsAcceptedAt, termsVersion)
    .run();

  try {
    const preference = await createCheckoutPreference(env, {
      purchaseId,
      courseTitle: course.titulo,
      price: course.precio,
      currency: course.moneda,
      payerEmail: session.user.email,
      payerName: session.user.nombre,
      siteUrl,
    });

    await env.DB.prepare('UPDATE purchases SET mp_preference_id = ?, actualizado = ? WHERE id = ?')
      .bind(preference.id, new Date().toISOString(), purchaseId)
      .run();

    await logAudit(env, request, {
      userId: session.user.id,
      actorEmail: session.user.email,
      action: 'purchase.created',
      details: `purchase=${purchaseId} monto=${course.precio} terms=${termsVersion}`,
    });

    const useSandbox = env.MP_SANDBOX === 'true';
    const checkoutUrl = useSandbox && preference.sandbox_init_point
      ? preference.sandbox_init_point
      : preference.init_point;

    return json({
      ok: true,
      purchaseId,
      checkoutUrl,
    });
  } catch (err) {
    console.error('[Checkout Error]', err);
    await env.DB.prepare("UPDATE purchases SET estado = 'cancelled', actualizado = ? WHERE id = ?")
      .bind(new Date().toISOString(), purchaseId)
      .run();
    return json({ error: 'No pudimos iniciar el pago con Mercado Pago. Intentá nuevamente.' }, 502);
  }
};
