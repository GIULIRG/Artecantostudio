import type { Env } from './types.ts';

interface SendEmailParams {
  to: string;
  subject: string;
  html: string;
}

async function sendEmail(env: Env, params: SendEmailParams): Promise<boolean> {
  const apiKey = env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return false;
  }

  const from = env.RESEND_FROM_EMAIL?.trim() || 'Daniel Rigoli Vocal Coach <onboarding@resend.dev>';

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [params.to],
      subject: params.subject,
      html: params.html,
    }),
  });

  return res.ok;
}

export async function sendWelcomeCourseEmail(
  env: Env,
  to: string,
  nombre: string,
  siteUrl: string
): Promise<boolean> {
  const courseLink = `${siteUrl}/mi-curso.html`;
  const safeName = escapeHtml(nombre || 'cantante');

  return sendEmail(env, {
    to,
    subject: '¡Bienvenido/a al Curso Online de Canto! · Daniel Rigoli',
    html: `
      <div style="font-family: Montserrat, Arial, sans-serif; background:#19072A; color:#F5EEF3; padding:32px 24px; border-radius:14px; max-width:560px; margin:0 auto;">
        <h1 style="margin:0 0 12px; color:#EC5CA0; font-size:26px; letter-spacing:1px;">¡YA TEN�0S ACCESO AL CURSO!</h1>
        <p style="line-height:1.65; color:#F5EEF3;">Hola ${safeName},</p>
        <p style="line-height:1.65; color:#D2C1CF;">
          Confirmamos tu pago correctamente. Ya podés ingresar a tu área de alumnos para ver las clases grabadas, descargar los materiales y avanzar a tu ritmo.
        </p>
        <p style="margin:28px 0;">
          <a href="${courseLink}" style="display:inline-block; background:#B0246F; color:#F5EEF3; text-decoration:none; font-weight:600; padding:14px 26px; border-radius:8px;">
            Ir a Mi Curso
          </a>
        </p>
        <p style="font-size:13px; color:#A894A5;">
          Si necesitás ayuda, respondé este correo o escribinos por WhatsApp al 341 368-3393.<br />
          Daniel Rigoli · Vocal Coach · Rosario, Argentina
        </p>
      </div>
    `,
  });
}

export async function sendPasswordResetEmail(
  env: Env,
  to: string,
  nombre: string,
  resetUrl: string
): Promise<boolean> {
  const safeName = escapeHtml(nombre || '');

  return sendEmail(env, {
    to,
    subject: 'Restablecé tu contraseña · Daniel Rigoli Vocal Coach',
    html: `
      <div style="font-family: Montserrat, Arial, sans-serif; background:#19072A; color:#F5EEF3; padding:32px 24px; border-radius:14px; max-width:560px; margin:0 auto;">
        <h1 style="margin:0 0 12px; color:#EC5CA0; font-size:24px;">RESTABLEC�0 TU CONTRASE�A</h1>
        <p style="line-height:1.65; color:#F5EEF3;">Hola ${safeName},</p>
        <p style="line-height:1.65; color:#D2C1CF;">
          Recibimos un pedido para cambiar la contraseña de tu cuenta. Tocá el botón para elegir una clave nueva. Este enlace es de un solo uso y vence en <strong>30 minutos</strong>.
        </p>
        <p style="margin:28px 0;">
          <a href="${resetUrl}" style="display:inline-block; background:#B0246F; color:#F5EEF3; text-decoration:none; font-weight:600; padding:14px 26px; border-radius:8px;">
            Crear nueva contraseña
          </a>
        </p>
        <p style="font-size:13px; color:#A894A5;">
          Si no pediste este cambio, podés ignorar este mail: tu cuenta sigue segura.
        </p>
      </div>
    `,
  });
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
