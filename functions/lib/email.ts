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

function wrapEmailLayout(title: string, bodyHtml: string): string {
  return `
    <div style="font-family: Montserrat, Arial, sans-serif; background:#19072A; color:#F5EEF3; padding:32px 24px; border-radius:14px; max-width:560px; margin:0 auto;">
      <h1 style="margin:0 0 12px; color:#EC5CA0; font-size:24px; letter-spacing:0.5px;">${title}</h1>
      ${bodyHtml}
      <p style="font-size:12px; color:#A894A5; margin-top:26px; border-top:1px solid rgba(176,36,111,0.28); padding-top:14px;">
        Daniel Rigoli · Vocal Coach · Rosario, Argentina · WhatsApp 341 368-3393
      </p>
    </div>
  `;
}

export async function sendEmailVerification(
  env: Env,
  to: string,
  nombre: string,
  verifyUrl: string
): Promise<boolean> {
  const safeName = escapeHtml(nombre || 'cantante');
  return sendEmail(env, {
    to,
    subject: 'Verificá tu correo electrónico · Daniel Rigoli Vocal Coach',
    html: wrapEmailLayout(
      'VERIFICÁ TU CORREO',
      `
        <p style="line-height:1.65;">Hola ${safeName},</p>
        <p style="line-height:1.65; color:#D2C1CF;">
          Para proteger tu cuenta y poder inscribirte al Curso Online de Canto, confirmá tu dirección de correo tocando este botón (válido por 24 horas):
        </p>
        <p style="margin:26px 0;">
          <a href="${verifyUrl}" style="display:inline-block; background:#B0246F; color:#F5EEF3; text-decoration:none; font-weight:600; padding:14px 26px; border-radius:8px;">
            Verificar mi correo
          </a>
        </p>
      `
    ),
  });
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
    html: wrapEmailLayout(
      '¡YA TENÉS ACCESO AL CURSO!',
      `
        <p style="line-height:1.65;">Hola ${safeName},</p>
        <p style="line-height:1.65; color:#D2C1CF;">
          Confirmamos tu pago correctamente. Ya podés ingresar a tu área de alumnos para ver las clases grabadas, descargar los materiales y avanzar a tu ritmo.
        </p>
        <p style="margin:26px 0;">
          <a href="${courseLink}" style="display:inline-block; background:#B0246F; color:#F5EEF3; text-decoration:none; font-weight:600; padding:14px 26px; border-radius:8px;">
            Ir a Mi Curso
          </a>
        </p>
      `
    ),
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
    html: wrapEmailLayout(
      'RESTABLECÉ TU CONTRASEÑA',
      `
        <p style="line-height:1.65;">Hola ${safeName},</p>
        <p style="line-height:1.65; color:#D2C1CF;">
          Recibimos un pedido para cambiar la contraseña de tu cuenta. Este enlace es de un solo uso y vence en <strong>30 minutos</strong>.
        </p>
        <p style="margin:26px 0;">
          <a href="${resetUrl}" style="display:inline-block; background:#B0246F; color:#F5EEF3; text-decoration:none; font-weight:600; padding:14px 26px; border-radius:8px;">
            Crear nueva contraseña
          </a>
        </p>
        <p style="font-size:13px; color:#A894A5;">Si no pediste este cambio, podés ignorar este correo.</p>
      `
    ),
  });
}

export async function sendPasswordChangedAlert(env: Env, to: string, nombre: string): Promise<boolean> {
  const safeName = escapeHtml(nombre || '');
  return sendEmail(env, {
    to,
    subject: 'Aviso de seguridad: tu contraseña fue modificada · Daniel Rigoli',
    html: wrapEmailLayout(
      'CONTRASEÑA ACTUALIZADA',
      `
        <p style="line-height:1.65;">Hola ${safeName},</p>
        <p style="line-height:1.65; color:#D2C1CF;">
          Te avisamos que la contraseña de tu cuenta fue modificada correctamente y se cerraron tus sesiones anteriores.
        </p>
        <p style="font-size:13px; color:#FBBF24;">
          Si no realizaste este cambio, escribinos de inmediato por WhatsApp al 341 368-3393.
        </p>
      `
    ),
  });
}

export async function sendNewDeviceLoginAlert(
  env: Env,
  to: string,
  nombre: string,
  deviceSummary: string,
  ip: string
): Promise<boolean> {
  const safeName = escapeHtml(nombre || '');
  const safeDevice = escapeHtml(deviceSummary || 'Dispositivo no identificado');
  const safeIp = escapeHtml(ip || '-');
  return sendEmail(env, {
    to,
    subject: 'Aviso de seguridad: inicio de sesión desde un dispositivo nuevo',
    html: wrapEmailLayout(
      'NUEVO INICIO DE SESIÓN',
      `
        <p style="line-height:1.65;">Hola ${safeName},</p>
        <p style="line-height:1.65; color:#D2C1CF;">
          Detectamos un inicio de sesión en tu cuenta desde un dispositivo o navegador nuevo:
        </p>
        <p style="background:rgba(51,10,46,0.9); padding:12px 14px; border-radius:8px; font-size:13px; color:#F5EEF3;">
          <strong>Dispositivo:</strong> ${safeDevice}<br />
          <strong>IP aproximada:</strong> ${safeIp}<br />
          <strong>Fecha (UTC):</strong> ${new Date().toISOString()}
        </p>
        <p style="font-size:13px; color:#A894A5;">
          Si fuiste vos, no tenés que hacer nada. Si no reconocés este acceso, restablecé tu contraseña cuanto antes.
        </p>
      `
    ),
  });
}

export async function sendRefundConfirmationUser(
  env: Env,
  to: string,
  nombre: string,
  codigo: string
): Promise<boolean> {
  const safeName = escapeHtml(nombre);
  const safeCode = escapeHtml(codigo);
  return sendEmail(env, {
    to,
    subject: `Constancia de solicitud de arrepentimiento (${safeCode}) · Daniel Rigoli`,
    html: wrapEmailLayout(
      'SOLICITUD REGISTRADA',
      `
        <p style="line-height:1.65;">Hola ${safeName},</p>
        <p style="line-height:1.65; color:#D2C1CF;">
          Recibimos tu solicitud mediante el Botón de Arrepentimiento (Resolución 424/2020 · art. 34 Ley 24.240).
        </p>
        <p style="background:rgba(79,15,54,0.85); border:1px solid #EC5CA0; padding:14px; border-radius:8px; text-align:center; font-size:18px; letter-spacing:1px;">
          <strong>Código de trámite: ${safeCode}</strong>
        </p>
        <p style="line-height:1.65; color:#D2C1CF;">
          Procesaremos tu solicitud dentro de las 24 horas hábiles y el reintegro se efectuará por el mismo medio de pago utilizado en Mercado Pago.
        </p>
      `
    ),
  });
}

export async function sendRefundNotificationAdmin(
  env: Env,
  params: { codigo: string; nombre: string; email: string; operacion: string; motivo: string }
): Promise<boolean> {
  const adminEmail = env.ADMIN_EMAIL?.trim();
  if (!adminEmail) return false;

  return sendEmail(env, {
    to: adminEmail,
    subject: `Nueva solicitud de arrepentimiento: ${params.codigo}`,
    html: wrapEmailLayout(
      'NUEVO ARREPENTIMIENTO',
      `
        <p style="line-height:1.65;">Se registró una nueva solicitud desde el Botón de Arrepentimiento:</p>
        <ul style="line-height:1.75; color:#D2C1CF;">
          <li><strong>Código:</strong> ${escapeHtml(params.codigo)}</li>
          <li><strong>Nombre:</strong> ${escapeHtml(params.nombre)}</li>
          <li><strong>Mail de compra:</strong> ${escapeHtml(params.email)}</li>
          <li><strong>Nº operación:</strong> ${escapeHtml(params.operacion || 'No informado')}</li>
          <li><strong>Motivo:</strong> ${escapeHtml(params.motivo || 'No informado')}</li>
        </ul>
        <p style="color:#F5EEF3;">Ingresá a <strong>/admin.html → Arrepentimientos</strong> para marcarlo como resuelto y revocar el acceso al curso.</p>
      `
    ),
  });
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
