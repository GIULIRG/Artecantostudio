import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

import { hashPassword, hmacSha256Hex } from '../functions/lib/crypto.ts';
import { isStreamTokenExpired, signCloudflareStreamVideo } from '../functions/lib/stream.ts';
import { onRequest as middleware } from '../functions/_middleware.ts';
import { onRequestPost as registerHandler } from '../functions/api/auth/register.ts';
import { onRequestPost as verifyEmailHandler } from '../functions/api/auth/verify-email.ts';
import { onRequestPost as loginHandler } from '../functions/api/auth/login.ts';
import { onRequestGet as meHandler } from '../functions/api/auth/me.ts';
import { onRequestPost as checkoutCreateHandler } from '../functions/api/checkout/create.ts';
import { onRequestPost as mpWebhookHandler } from '../functions/api/webhooks/mercadopago.ts';
import { onRequestGet as videoTokenHandler } from '../functions/api/video-token/[lessonId].ts';
import { onRequestGet as pdfHandler } from '../functions/api/pdf/[lessonId].ts';
import { onRequestPost as waitlistHandler } from '../functions/api/waitlist.ts';
import { onRequestPost as refundHandler } from '../functions/api/refunds.ts';
import { onRequestGet as exportDataHandler } from '../functions/api/student/export-data.ts';
import { onRequestPost as deleteAccountHandler } from '../functions/api/student/delete-account.ts';
import { onRequestPut as adminCourseHandler } from '../functions/api/admin/course.ts';
import { onRequestPost as adminRefundHandler } from '../functions/api/admin/refunds.ts';
import type { Env } from '../functions/lib/types.ts';

function createD1Mock(): D1Database {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(fs.readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8'));
  sqlite.exec(fs.readFileSync(new URL('../migrations/0002_seed.sql', import.meta.url), 'utf8'));
  sqlite.exec(fs.readFileSync(new URL('../migrations/0003_legal_security.sql', import.meta.url), 'utf8'));

  return {
    prepare(query: string) {
      let bound: unknown[] = [];
      const stmt = sqlite.prepare(query);
      const wrapper = {
        bind(...values: unknown[]) {
          bound = values;
          return wrapper;
        },
        async first<T = Record<string, unknown>>() {
          const row = stmt.get(...(bound as never[])) as T | undefined;
          return row ?? null;
        },
        async all<T = Record<string, unknown>>() {
          const results = stmt.all(...(bound as never[])) as T[];
          return { results, success: true, meta: {} };
        },
        async run() {
          const info = stmt.run(...(bound as never[]));
          return { success: true, meta: info };
        },
      };
      return wrapper;
    },
  } as unknown as D1Database;
}

function createR2Mock(): R2Bucket {
  const store = new Map<string, { body: Uint8Array; contentType: string }>();
  return {
    async put(key: string, value: ArrayBuffer | Uint8Array | string, opts?: { httpMetadata?: { contentType?: string } }) {
      const bytes =
        typeof value === 'string'
          ? new TextEncoder().encode(value)
          : value instanceof Uint8Array
            ? value
            : new Uint8Array(value);
      store.set(key, { body: bytes, contentType: opts?.httpMetadata?.contentType || 'application/octet-stream' });
      return {} as R2Object;
    },
    async get(key: string) {
      const item = store.get(key);
      if (!item) return null;
      return {
        body: item.body,
        httpMetadata: { contentType: item.contentType },
      } as unknown as R2ObjectBody;
    },
  } as unknown as R2Bucket;
}

async function generateTestStreamKey(): Promise<{ keyId: string; jwkB64: string }> {
  const pair = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify']
  );
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return {
    keyId: 'test-stream-kid-1',
    jwkB64: btoa(JSON.stringify(jwk)),
  };
}

function makeCtx(request: Request, env: Env, params: Record<string, string> = {}) {
  return {
    request,
    env,
    params,
    next: async () => new Response('ok'),
    waitUntil: () => {},
    passThroughOnException: () => {},
    data: {},
    functionPath: '',
  } as unknown as EventContext<Env, string, Record<string, unknown>>;
}

async function makeSignedMpWebhookRequest(paymentId: string, secret: string): Promise<Request> {
  const ts = String(Math.floor(Date.now() / 1000));
  const reqId = `req-${paymentId}`;
  const manifest = `id:${paymentId.toLowerCase()};request-id:${reqId};ts:${ts};`;
  const v1 = await hmacSha256Hex(secret, manifest);

  return new Request(`https://danielrigoli.com/api/webhooks/mercadopago?type=payment&data.id=${paymentId}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-signature': `ts=${ts},v1=${v1}`,
      'x-request-id': reqId,
    },
    body: JSON.stringify({ type: 'payment', data: { id: paymentId } }),
  });
}

test('Flujo integral: auth (10+ chars, verify email, new device, rate limit), checkout + términos, MP webhooks, Stream, R2, arrepentimiento y derechos Ley 25.326', async () => {
  const db = createD1Mock();
  const bucket = createR2Mock();
  const streamKey = await generateTestStreamKey();

  const env: Env = {
    DB: db,
    BUCKET: bucket,
    SITE_URL: 'https://danielrigoli.com',
    STREAM_CUSTOMER_SUBDOMAIN: 'customer-test.cloudflarestream.com',
    ADMIN_EMAIL: 'daniel@danielrigoli.com',
    MP_ACCESS_TOKEN: 'TEST-MP-TOKEN',
    MP_WEBHOOK_SECRET: 'super-secret-mp-webhook',
    STREAM_SIGNING_KEY_ID: streamKey.keyId,
    STREAM_SIGNING_KEY_JWK: streamKey.jwkB64,
    RESEND_API_KEY: 're_test_key',
    SESSION_SECRET: 'super-secret-session',
    MP_SANDBOX: 'true',
  };

  // Publicamos el curso y cargamos video + PDF en les-1-1
  await db.prepare('UPDATE courses SET publicado = 1, precio = 49000 WHERE id = ?').bind('curso-canto-online').run();
  await bucket.put('materiales/guia-1.pdf', '%PDF-1.4 contenido de prueba', {
    httpMetadata: { contentType: 'application/pdf' },
  });
  await db
    .prepare('UPDATE lessons SET stream_video_id = ?, pdf_key = ?, pdf_nombre = ? WHERE id = ?')
    .bind('video-uid-abc123', 'materiales/guia-1.pdf', 'Guia 1.pdf', 'les-1-1')
    .run();

  // Creamos cuenta admin de Daniel para pruebas del panel admin
  const adminHash = await hashPassword('AdminSuperClave2026!');
  await db
    .prepare('INSERT INTO users (id, email, nombre, password_hash, salt, rol, email_verified) VALUES (?, ?, ?, ?, ?, ?, 1)')
    .bind('admin-1', 'daniel@danielrigoli.com', 'Daniel Rigoli', adminHash.hash, adminHash.salt, 'admin')
    .run();

  const mockPayments = new Map<string, { id: string; status: string; transaction_amount: number; external_reference: string }>();
  const sentEmails: Array<{ to: string; subject: string; html: string }> = [];

  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

    if (url.startsWith('https://api.mercadopago.com/checkout/preferences')) {
      const sent = JSON.parse(String(init?.body || '{}'));
      assert.equal(sent.items[0].unit_price, 49000, 'El precio enviado a MP debe salir de D1');
      return new Response(
        JSON.stringify({
          id: 'pref-test-1',
          init_point: 'https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=pref-test-1',
          sandbox_init_point: 'https://sandbox.mercadopago.com.ar/checkout/v1/redirect?pref_id=pref-test-1',
        }),
        { status: 200 }
      );
    }

    if (url.startsWith('https://api.mercadopago.com/v1/payments/')) {
      const pid = url.split('/').pop() || '';
      const found = mockPayments.get(pid);
      if (!found) return new Response('not found', { status: 404 });
      return new Response(JSON.stringify(found), { status: 200 });
    }

    if (url === 'https://api.resend.com/emails') {
      const payload = JSON.parse(String(init?.body || '{}')) as { to: string[]; subject: string; html: string };
      sentEmails.push({ to: payload.to[0], subject: payload.subject, html: payload.html });
      return new Response(JSON.stringify({ id: `email-${sentEmails.length}` }), { status: 200 });
    }

    return originalFetch(input, init);
  }) as typeof fetch;

  try {
    // 1) Lista de espera
    const wlRes = await waitlistHandler(
      makeCtx(
        new Request('https://danielrigoli.com/api/waitlist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'interesado@test.com' }),
        }),
        env
      )
    );
    assert.equal(wlRes.status, 200);

    // 2) Política de contraseñas: < 10 caracteres o contraseña común deben ser rechazadas
    const shortPassRes = await registerHandler(
      makeCtx(
        new Request('https://danielrigoli.com/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ nombre: 'Sofía Test', email: 'sofia@test.com', password: 'corta123' }),
        }),
        env
      )
    );
    assert.equal(shortPassRes.status, 400);

    const commonPassRes = await registerHandler(
      makeCtx(
        new Request('https://danielrigoli.com/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ nombre: 'Sofía Test', email: 'sofia@test.com', password: 'password123' }),
        }),
        env
      )
    );
    assert.equal(commonPassRes.status, 400);

    // 3) Registro válido (PBKDF2-SHA256 + cookie HttpOnly/Secure/SameSite=Lax + mail de verificación)
    const regRes = await registerHandler(
      makeCtx(
        new Request('https://danielrigoli.com/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0 DeviceA' },
          body: JSON.stringify({
            nombre: 'Sofía Test',
            email: 'sofia@test.com',
            password: 'MiClaveSegura2026!',
          }),
        }),
        env
      )
    );
    assert.equal(regRes.status, 201);
    const setCookie = regRes.headers.get('Set-Cookie') || '';
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /Secure/i);
    assert.match(setCookie, /SameSite=Lax/i);
    const cookieHeader = setCookie.split(';')[0];
    const regJson = (await regRes.json()) as { csrfToken: string };
    assert.ok(regJson.csrfToken.length > 20);

    // Extraer token de verificación enviado en el mail de Resend
    const verifyMail = sentEmails.find((e) => e.to === 'sofia@test.com' && e.subject.includes('Verificá'));
    assert.ok(verifyMail, 'Debe enviarse mail de verificación al registrarse');
    const tokenMatch = verifyMail.html.match(/verificar-email\.html\?token=([a-f0-9]+)/i);
    assert.ok(tokenMatch?.[1], 'El mail debe incluir token de verificación');
    const verifyToken = tokenMatch[1];

    // 4) Protección CSRF
    const csrfFail = await middleware(
      makeCtx(
        new Request('https://danielrigoli.com/api/checkout/create', {
          method: 'POST',
          headers: { Cookie: cookieHeader, Origin: 'https://danielrigoli.com' },
        }),
        env
      )
    );
    assert.equal(csrfFail.status, 403);

    // 5) No se puede comprar sin verificar el mail (403)
    const unverifiedCheckout = await checkoutCreateHandler(
      makeCtx(
        new Request('https://danielrigoli.com/api/checkout/create', {
          method: 'POST',
          headers: { Cookie: cookieHeader, 'X-CSRF-Token': regJson.csrfToken, 'Content-Type': 'application/json' },
          body: JSON.stringify({ termsAccepted: true }),
        }),
        env
      )
    );
    assert.equal(unverifiedCheckout.status, 403);

    // 6) Verificar mail con el token -> éxito
    const verifyRes = await verifyEmailHandler(
      makeCtx(
        new Request('https://danielrigoli.com/api/auth/verify-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: verifyToken }),
        }),
        env
      )
    );
    assert.equal(verifyRes.status, 200);

    // 7) No se puede comprar sin aceptar Términos (400)
    const noTermsCheckout = await checkoutCreateHandler(
      makeCtx(
        new Request('https://danielrigoli.com/api/checkout/create', {
          method: 'POST',
          headers: { Cookie: cookieHeader, 'X-CSRF-Token': regJson.csrfToken, 'Content-Type': 'application/json' },
          body: JSON.stringify({ termsAccepted: false }),
        }),
        env
      )
    );
    assert.equal(noTermsCheckout.status, 400);

    // 8) Alumno SIN inscripción intenta ver video o bajar PDF -> 403
    const deniedVideo = await videoTokenHandler(
      makeCtx(new Request('https://danielrigoli.com/api/video-token/les-1-1', { headers: { Cookie: cookieHeader } }), env, { lessonId: 'les-1-1' })
    );
    assert.equal(deniedVideo.status, 403);

    const deniedPdf = await pdfHandler(
      makeCtx(new Request('https://danielrigoli.com/api/pdf/les-1-1', { headers: { Cookie: cookieHeader } }), env, { lessonId: 'les-1-1' })
    );
    assert.equal(deniedPdf.status, 403);

    const deniedAdmin = await adminCourseHandler(
      makeCtx(
        new Request('https://danielrigoli.com/api/admin/course', {
          method: 'PUT',
          headers: { Cookie: cookieHeader, 'Content-Type': 'application/json' },
          body: JSON.stringify({ titulo: 'Hack', precio: 0, publicado: true }),
        }),
        env
      )
    );
    assert.equal(deniedAdmin.status, 403);

    // 9) Checkout con mail verificado y términos aceptados -> guarda terms_accepted_at y terms_version
    const checkoutRes = await checkoutCreateHandler(
      makeCtx(
        new Request('https://danielrigoli.com/api/checkout/create', {
          method: 'POST',
          headers: { Cookie: cookieHeader, 'X-CSRF-Token': regJson.csrfToken, 'Content-Type': 'application/json' },
          body: JSON.stringify({ termsAccepted: true }),
        }),
        env
      )
    );
    assert.equal(checkoutRes.status, 200);
    const { purchaseId, checkoutUrl } = (await checkoutRes.json()) as { purchaseId: string; checkoutUrl: string };
    assert.match(checkoutUrl, /mercadopago\.com\.ar/);

    const savedPurchase = await db
      .prepare('SELECT terms_accepted_at, terms_version FROM purchases WHERE id = ?')
      .bind(purchaseId)
      .first<{ terms_accepted_at: string; terms_version: string }>();
    assert.ok(savedPurchase?.terms_accepted_at);
    assert.equal(savedPurchase?.terms_version, '2026-01');

    // 10) Webhooks Mercado Pago: firma inválida, pendiente, rechazada, aprobada y duplicada
    const badSigRes = await mpWebhookHandler(
      makeCtx(
        new Request('https://danielrigoli.com/api/webhooks/mercadopago?type=payment&data.id=999', {
          method: 'POST',
          headers: { 'x-signature': 'ts=123,v1=invalida', 'x-request-id': 'r1' },
          body: JSON.stringify({ type: 'payment', data: { id: '999' } }),
        }),
        env
      )
    );
    assert.equal(badSigRes.status, 401);

    mockPayments.set('1001', { id: '1001', status: 'pending', transaction_amount: 49000, external_reference: purchaseId });
    assert.equal((await mpWebhookHandler(makeCtx(await makeSignedMpWebhookRequest('1001', env.MP_WEBHOOK_SECRET!), env))).status, 200);
    const mePending = (await (await meHandler(makeCtx(new Request('https://danielrigoli.com/api/auth/me', { headers: { Cookie: cookieHeader } }), env))).json()) as { enrolled: boolean };
    assert.equal(mePending.enrolled, false);

    const checkout2 = (await (
      await checkoutCreateHandler(
        makeCtx(
          new Request('https://danielrigoli.com/api/checkout/create', {
            method: 'POST',
            headers: { Cookie: cookieHeader, 'X-CSRF-Token': regJson.csrfToken, 'Content-Type': 'application/json' },
            body: JSON.stringify({ termsAccepted: true }),
          }),
          env
        )
      )
    ).json()) as { purchaseId: string };
    mockPayments.set('1002', { id: '1002', status: 'rejected', transaction_amount: 49000, external_reference: checkout2.purchaseId });
    assert.equal((await mpWebhookHandler(makeCtx(await makeSignedMpWebhookRequest('1002', env.MP_WEBHOOK_SECRET!), env))).status, 200);
    assert.equal((await db.prepare('SELECT estado FROM purchases WHERE id = ?').bind(checkout2.purchaseId).first<{ estado: string }>())?.estado, 'rejected');

    const welcomeCountBefore = sentEmails.filter((e) => e.subject.includes('Bienvenido')).length;
    mockPayments.set('1003', { id: '1003', status: 'approved', transaction_amount: 49000, external_reference: purchaseId });
    assert.equal((await mpWebhookHandler(makeCtx(await makeSignedMpWebhookRequest('1003', env.MP_WEBHOOK_SECRET!), env))).status, 200);
    assert.equal(sentEmails.filter((e) => e.subject.includes('Bienvenido')).length, welcomeCountBefore + 1);

    // Webhook duplicado idempotente
    const dupRes = await mpWebhookHandler(makeCtx(await makeSignedMpWebhookRequest('1003', env.MP_WEBHOOK_SECRET!), env));
    assert.equal(((await dupRes.json()) as { idempotent?: boolean }).idempotent, true);
    assert.equal(sentEmails.filter((e) => e.subject.includes('Bienvenido')).length, welcomeCountBefore + 1);

    // 11) Video firmado (10 min), token vencido y PDF R2 privado
    const videoOk = await videoTokenHandler(
      makeCtx(new Request('https://danielrigoli.com/api/video-token/les-1-1', { headers: { Cookie: cookieHeader } }), env, { lessonId: 'les-1-1' })
    );
    assert.equal(videoOk.status, 200);
    const videoJson = (await videoOk.json()) as { token: string; watermarkText: string };
    assert.equal(videoJson.watermarkText, 'sofia@test.com');
    assert.equal(isStreamTokenExpired(videoJson.token), false);

    const expiredSigned = await signCloudflareStreamVideo(env, 'video-uid-abc123', -10);
    assert.equal(isStreamTokenExpired(expiredSigned.token), true);

    const pdfOk = await pdfHandler(
      makeCtx(new Request('https://danielrigoli.com/api/pdf/les-1-1', { headers: { Cookie: cookieHeader } }), env, { lessonId: 'les-1-1' })
    );
    assert.equal(pdfOk.status, 200);
    assert.equal(pdfOk.headers.get('Content-Type'), 'application/pdf');

    // 12) Botón de arrepentimiento (sin login) + resolución desde Admin revoca acceso
    const refundRes = await refundHandler(
      makeCtx(
        new Request('https://danielrigoli.com/api/refunds', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ nombre: 'Sofía Test', email: 'sofia@test.com', operacion: '1003', motivo: 'Prueba' }),
        }),
        env
      )
    );
    assert.equal(refundRes.status, 201);
    const refundJson = (await refundRes.json()) as { codigo: string };
    assert.match(refundJson.codigo, /^ARR-\d{8}-[A-F0-9]{6}$/);
    assert.ok(sentEmails.some((e) => e.to === 'daniel@danielrigoli.com' && e.subject.includes(refundJson.codigo)));

    // Login como Admin desde dispositivo nuevo y resolver arrepentimiento
    const adminLoginRes = await loginHandler(
      makeCtx(
        new Request('https://danielrigoli.com/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'User-Agent': 'AdminBrowser/1.0' },
          body: JSON.stringify({ email: 'daniel@danielrigoli.com', password: 'AdminSuperClave2026!' }),
        }),
        env
      )
    );
    assert.equal(adminLoginRes.status, 200);
    const adminCookie = (adminLoginRes.headers.get('Set-Cookie') || '').split(';')[0];
    const refundRow = await db.prepare('SELECT id FROM refunds WHERE codigo = ?').bind(refundJson.codigo).first<{ id: string }>();
    assert.ok(refundRow);

    const resolveRes = await adminRefundHandler(
      makeCtx(
        new Request('https://danielrigoli.com/api/admin/refunds', {
          method: 'POST',
          headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({ refundId: refundRow.id, revokeAccess: true }),
        }),
        env
      )
    );
    assert.equal(resolveRes.status, 200);
    const revokedVideo = await videoTokenHandler(
      makeCtx(new Request('https://danielrigoli.com/api/video-token/les-1-1', { headers: { Cookie: cookieHeader } }), env, { lessonId: 'les-1-1' })
    );
    assert.equal(revokedVideo.status, 403, 'Luego de resolver arrepentimiento el acceso debe quedar revocado');

    // 13) Login desde dispositivo nuevo envía alerta por mail
    const newDevLogin = await loginHandler(
      makeCtx(
        new Request('https://danielrigoli.com/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'User-Agent': 'iPhone Safari Nuevo' },
          body: JSON.stringify({ email: 'sofia@test.com', password: 'MiClaveSegura2026!' }),
        }),
        env
      )
    );
    assert.equal(newDevLogin.status, 200);
    assert.ok(sentEmails.some((e) => e.to === 'sofia@test.com' && e.subject.includes('dispositivo nuevo')));
    const newCookie = (newDevLogin.headers.get('Set-Cookie') || '').split(';')[0];

    // 14) Descargar mis datos (JSON) + Eliminar mi cuenta (conservando purchase contable sin PII)
    const exportRes = await exportDataHandler(
      makeCtx(new Request('https://danielrigoli.com/api/student/export-data', { headers: { Cookie: newCookie } }), env)
    );
    assert.equal(exportRes.status, 200);
    const exportedJson = (await exportRes.json()) as { cuenta: { email: string }; compras: unknown[] };
    assert.equal(exportedJson.cuenta.email, 'sofia@test.com');
    assert.ok(exportedJson.compras.length >= 1);

    const deleteRes = await deleteAccountHandler(
      makeCtx(
        new Request('https://danielrigoli.com/api/student/delete-account', {
          method: 'POST',
          headers: { Cookie: newCookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: 'MiClaveSegura2026!', confirm: 'ELIMINAR' }),
        }),
        env
      )
    );
    assert.equal(deleteRes.status, 200);

    const purchaseStillExists = await db.prepare('SELECT id, monto FROM purchases WHERE id = ?').bind(purchaseId).first<{ id: string; monto: number }>();
    assert.equal(purchaseStillExists?.monto, 49000, 'El registro contable de compra debe conservarse');

    // 15) Login con contraseña incorrecta varias veces -> bloqueo 429
    for (let i = 1; i <= 6; i++) {
      const loginBad = await loginHandler(
        makeCtx(
          new Request('https://danielrigoli.com/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.10' },
            body: JSON.stringify({ email: 'daniel@danielrigoli.com', password: 'ClaveIncorrecta999!' }),
          }),
          env
        )
      );
      if (i <= 5) {
        assert.equal(loginBad.status, 401);
        assert.equal(((await loginBad.json()) as { error: string }).error, 'Mail o contraseña incorrectos.');
      } else {
        assert.equal(loginBad.status, 429);
      }
    }

    // 16) Verificar que el registro de auditoría guardó los eventos clave
    const auditCount = await db.prepare('SELECT COUNT(*) AS c FROM audit_logs').first<{ c: number }>();
    assert.ok((auditCount?.c ?? 0) >= 8, 'Debe haber registros de auditoría en D1');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
