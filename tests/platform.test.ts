import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

import { hmacSha256Hex } from '../functions/lib/crypto.ts';
import { isStreamTokenExpired, signCloudflareStreamVideo } from '../functions/lib/stream.ts';
import { onRequest as middleware } from '../functions/_middleware.ts';
import { onRequestPost as registerHandler } from '../functions/api/auth/register.ts';
import { onRequestPost as loginHandler } from '../functions/api/auth/login.ts';
import { onRequestGet as meHandler } from '../functions/api/auth/me.ts';
import { onRequestPost as checkoutCreateHandler } from '../functions/api/checkout/create.ts';
import { onRequestPost as mpWebhookHandler } from '../functions/api/webhooks/mercadopago.ts';
import { onRequestGet as videoTokenHandler } from '../functions/api/video-token/[lessonId].ts';
import { onRequestGet as pdfHandler } from '../functions/api/pdf/[lessonId].ts';
import { onRequestPost as waitlistHandler } from '../functions/api/waitlist.ts';
import { onRequestPut as adminCourseHandler } from '../functions/api/admin/course.ts';
import type { Env } from '../functions/lib/types.ts';

/**
 * Adaptador liviano de Cloudflare D1 sobre SQLite real en memoria (node:sqlite)
 * que ejecuta exactamente nuestras migraciones 0001_init.sql y 0002_seed.sql.
 */
function createD1Mock(): D1Database {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(fs.readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8'));
  sqlite.exec(fs.readFileSync(new URL('../migrations/0002_seed.sql', import.meta.url), 'utf8'));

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

async function makeSignedMpWebhookRequest(
  env: Env,
  paymentId: string,
  secret: string
): Promise<Request> {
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

test('Flujo completo de plataforma: auth, rate limit, compra MP (aprobada/rechazada/pendiente/duplicada), Stream firmado y PDF privado R2', async () => {
  const db = createD1Mock();
  const bucket = createR2Mock();
  const streamKey = await generateTestStreamKey();

  const env: Env = {
    DB: db,
    BUCKET: bucket,
    SITE_URL: 'https://danielrigoli.com',
    STREAM_CUSTOMER_SUBDOMAIN: 'customer-test.cloudflarestream.com',
    MP_ACCESS_TOKEN: 'TEST-MP-TOKEN',
    MP_WEBHOOK_SECRET: 'super-secret-mp-webhook',
    STREAM_SIGNING_KEY_ID: streamKey.keyId,
    STREAM_SIGNING_KEY_JWK: streamKey.jwkB64,
    RESEND_API_KEY: 're_test_key',
    SESSION_SECRET: 'super-secret-session',
    MP_SANDBOX: 'true',
  };

  // Publicamos el curso y cargamos un video + PDF de prueba en la lección les-1-1
  await db.prepare('UPDATE courses SET publicado = 1, precio = 49000 WHERE id = ?').bind('curso-canto-online').run();
  await bucket.put('materiales/guia-1.pdf', '%PDF-1.4 contenido de prueba', {
    httpMetadata: { contentType: 'application/pdf' },
  });
  await db
    .prepare('UPDATE lessons SET stream_video_id = ?, pdf_key = ?, pdf_nombre = ? WHERE id = ?')
    .bind('video-uid-abc123', 'materiales/guia-1.pdf', 'Guia 1.pdf', 'les-1-1')
    .run();

  // Mock global de fetch para Mercado Pago y Resend
  const mockPayments = new Map<string, { id: string; status: string; transaction_amount: number; external_reference: string }>();
  let resendEmailsSent = 0;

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
      resendEmailsSent++;
      return new Response(JSON.stringify({ id: `email-${resendEmailsSent}` }), { status: 200 });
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

    // 2) Registro de alumno (PBKDF2-SHA256 + cookie HttpOnly/Secure/SameSite=Lax)
    const regRes = await registerHandler(
      makeCtx(
        new Request('https://danielrigoli.com/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            nombre: 'Sofía Test',
            email: 'sofia@test.com',
            password: 'MiClaveSegura123',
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

    // Verificar que la contraseña NO se guardó en texto plano
    const storedUser = await db
      .prepare('SELECT password_hash, salt FROM users WHERE email = ?')
      .bind('sofia@test.com')
      .first<{ password_hash: string; salt: string }>();
    assert.ok(storedUser);
    assert.notEqual(storedUser.password_hash, 'MiClaveSegura123');
    assert.equal(storedUser.password_hash.length, 64);

    // 3) Protección CSRF: POST autenticado sin X-CSRF-Token debe dar 403 en el middleware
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

    // 4) Alumno SIN inscripción intenta ver un video o descargar un PDF -> DEBE FALLAR (403)
    const deniedVideo = await videoTokenHandler(
      makeCtx(
        new Request('https://danielrigoli.com/api/video-token/les-1-1', {
          headers: { Cookie: cookieHeader },
        }),
        env,
        { lessonId: 'les-1-1' }
      )
    );
    assert.equal(deniedVideo.status, 403, 'Alumno sin inscripción no puede pedir token de video');

    const deniedPdf = await pdfHandler(
      makeCtx(
        new Request('https://danielrigoli.com/api/pdf/les-1-1', {
          headers: { Cookie: cookieHeader },
        }),
        env,
        { lessonId: 'les-1-1' }
      )
    );
    assert.equal(deniedPdf.status, 403, 'Alumno sin inscripción no puede descargar PDF privado');

    // Alumno normal intentando acceder a endpoint de admin -> 403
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

    // 5) Iniciar checkout -> crea compra pendiente con precio de D1
    const checkoutRes = await checkoutCreateHandler(
      makeCtx(
        new Request('https://danielrigoli.com/api/checkout/create', {
          method: 'POST',
          headers: { Cookie: cookieHeader, 'X-CSRF-Token': regJson.csrfToken },
        }),
        env
      )
    );
    assert.equal(checkoutRes.status, 200);
    const { purchaseId, checkoutUrl } = (await checkoutRes.json()) as { purchaseId: string; checkoutUrl: string };
    assert.ok(purchaseId);
    assert.match(checkoutUrl, /mercadopago\.com\.ar/);

    // 6) Webhook con firma inválida -> 401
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

    // 7) Compra PENDIENTE -> NO otorga acceso
    mockPayments.set('1001', { id: '1001', status: 'pending', transaction_amount: 49000, external_reference: purchaseId });
    const pendingRes = await mpWebhookHandler(
      makeCtx(await makeSignedMpWebhookRequest(env, '1001', env.MP_WEBHOOK_SECRET!), env)
    );
    assert.equal(pendingRes.status, 200);
    const mePending = (await (
      await meHandler(makeCtx(new Request('https://danielrigoli.com/api/auth/me', { headers: { Cookie: cookieHeader } }), env))
    ).json()) as { enrolled: boolean };
    assert.equal(mePending.enrolled, false, 'Un pago pendiente no debe habilitar el curso');

    // 8) Compra RECHAZADA -> NO otorga acceso
    const checkout2 = (await (
      await checkoutCreateHandler(
        makeCtx(
          new Request('https://danielrigoli.com/api/checkout/create', {
            method: 'POST',
            headers: { Cookie: cookieHeader, 'X-CSRF-Token': regJson.csrfToken },
          }),
          env
        )
      )
    ).json()) as { purchaseId: string };
    mockPayments.set('1002', { id: '1002', status: 'rejected', transaction_amount: 49000, external_reference: checkout2.purchaseId });
    const rejectedRes = await mpWebhookHandler(
      makeCtx(await makeSignedMpWebhookRequest(env, '1002', env.MP_WEBHOOK_SECRET!), env)
    );
    assert.equal(rejectedRes.status, 200);
    const rejectedRow = await db
      .prepare('SELECT estado FROM purchases WHERE id = ?')
      .bind(checkout2.purchaseId)
      .first<{ estado: string }>();
    assert.equal(rejectedRow?.estado, 'rejected');

    // 9) Compra APROBADA -> habilita acceso y envía 1 mail de bienvenida con Resend
    mockPayments.set('1003', { id: '1003', status: 'approved', transaction_amount: 49000, external_reference: purchaseId });
    const approvedRes = await mpWebhookHandler(
      makeCtx(await makeSignedMpWebhookRequest(env, '1003', env.MP_WEBHOOK_SECRET!), env)
    );
    assert.equal(approvedRes.status, 200);
    assert.equal(resendEmailsSent, 1);

    // 10) Webhook DUPLICADO (idempotencia) -> responde 200 y NO reenvía mail ni duplica acceso
    const dupRes = await mpWebhookHandler(
      makeCtx(await makeSignedMpWebhookRequest(env, '1003', env.MP_WEBHOOK_SECRET!), env)
    );
    assert.equal(dupRes.status, 200);
    const dupJson = (await dupRes.json()) as { idempotent?: boolean };
    assert.equal(dupJson.idempotent, true);
    assert.equal(resendEmailsSent, 1, 'Webhook duplicado no debe mandar dos mails');

    // 11) Ahora alumno INSCRIPTO puede obtener token de video firmado (10 min) y descargar PDF de R2
    const videoOk = await videoTokenHandler(
      makeCtx(
        new Request('https://danielrigoli.com/api/video-token/les-1-1', {
          headers: { Cookie: cookieHeader },
        }),
        env,
        { lessonId: 'les-1-1' }
      )
    );
    assert.equal(videoOk.status, 200);
    const videoJson = (await videoOk.json()) as { token: string; iframeUrl: string; watermarkText: string };
    assert.equal(videoJson.watermarkText, 'sofia@test.com');
    assert.equal(isStreamTokenExpired(videoJson.token), false);
    assert.match(videoJson.iframeUrl, /cloudflarestream\.com/);

    // 12) Token de video VENCIDO
    const expiredSigned = await signCloudflareStreamVideo(env, 'video-uid-abc123', -10);
    assert.equal(isStreamTokenExpired(expiredSigned.token), true, 'Un token vencido debe detectarse como expirado');

    // Descarga de PDF desde R2 privado
    const pdfOk = await pdfHandler(
      makeCtx(
        new Request('https://danielrigoli.com/api/pdf/les-1-1', {
          headers: { Cookie: cookieHeader },
        }),
        env,
        { lessonId: 'les-1-1' }
      )
    );
    assert.equal(pdfOk.status, 200);
    assert.equal(pdfOk.headers.get('Content-Type'), 'application/pdf');
    assert.match(pdfOk.headers.get('Content-Disposition') || '', /attachment/);

    // 13) Login con contraseña incorrecta varias veces -> mensaje genérico + bloqueo 429
    for (let i = 1; i <= 6; i++) {
      const loginBad = await loginHandler(
        makeCtx(
          new Request('https://danielrigoli.com/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.10' },
            body: JSON.stringify({ email: 'sofia@test.com', password: 'ClaveIncorrecta!' }),
          }),
          env
        )
      );
      if (i <= 5) {
        assert.equal(loginBad.status, 401);
        const body = (await loginBad.json()) as { error: string };
        assert.equal(body.error, 'Mail o contraseña incorrectos.');
      } else {
        assert.equal(loginBad.status, 429, 'El 6to intento fallido debe ser bloqueado por rate limit');
      }
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});
