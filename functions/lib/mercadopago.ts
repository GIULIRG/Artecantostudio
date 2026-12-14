import { hmacSha256Hex, timingSafeEqual } from './crypto.ts';
import type { Env } from './types.ts';

export interface MpPreferenceResponse {
  id: string;
  init_point: string;
  sandbox_init_point?: string;
}

export interface MpPaymentResponse {
  id: number | string;
  status: string;
  status_detail?: string;
  transaction_amount: number;
  currency_id?: string;
  external_reference?: string;
}

/**
 * Crea una preferencia de Mercado Pago Checkout Pro con el precio leído de D1.
 */
export async function createCheckoutPreference(
  env: Env,
  params: {
    purchaseId: string;
    courseTitle: string;
    price: number;
    currency: string;
    payerEmail: string;
    payerName: string;
    siteUrl: string;
  }
): Promise<MpPreferenceResponse> {
  const token = env.MP_ACCESS_TOKEN?.trim();
  if (!token) {
    throw new Error('MP_ACCESS_TOKEN no configurado');
  }

  const body = {
    items: [
      {
        id: params.purchaseId,
        title: params.courseTitle,
        quantity: 1,
        unit_price: Number(params.price),
        currency_id: params.currency || 'ARS',
      },
    ],
    payer: {
      email: params.payerEmail,
      name: params.payerName,
    },
    external_reference: params.purchaseId,
    back_urls: {
      success: `${params.siteUrl}/pago-exitoso.html`,
      pending: `${params.siteUrl}/pago-pendiente.html`,
      failure: `${params.siteUrl}/pago-error.html`,
    },
    auto_return: 'approved',
    notification_url: `${params.siteUrl}/api/webhooks/mercadopago`,
    statement_descriptor: 'DANIEL RIGOLI VOCAL',
  };

  const res = await fetch('https://api.mercadopago.com/checkout/preferences', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'X-Idempotency-Key': params.purchaseId,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Error al crear preferencia en Mercado Pago (${res.status}): ${errText}`);
  }

  return (await res.json()) as MpPreferenceResponse;
}

/**
 * Valida la firma x-signature del webhook de Mercado Pago usando HMAC-SHA256.
 * Formato de x-signature: "ts=1700000000,v1=<hex>"
 * Manifest oficial: "id:<data.id>;request-id:<x-request-id>;ts:<ts>;"
 */
export async function verifyMercadoPagoSignature(params: {
  secret: string;
  xSignature: string | null;
  xRequestId: string | null;
  dataId: string | null;
}): Promise<boolean> {
  const { secret, xSignature, xRequestId, dataId } = params;
  if (!secret || !xSignature || !dataId) return false;

  const parts = new Map<string, string>();
  for (const segment of xSignature.split(',')) {
    const [k, v] = segment.split('=').map((s) => s.trim());
    if (k && v) parts.set(k, v);
  }

  const ts = parts.get('ts');
  const v1 = parts.get('v1');
  if (!ts || !v1) return false;

  // Rechazar firmas muy antiguas (> 10 minutos) si ts es numérico
  const tsNum = Number(ts);
  if (!Number.isFinite(tsNum)) return false;

  const normalizedId = /^[a-zA-Z0-9]+$/.test(dataId) ? dataId.toLowerCase() : dataId;
  let manifest = `id:${normalizedId};`;
  if (xRequestId) {
    manifest += `request-id:${xRequestId};`;
  }
  manifest += `ts:${ts};`;

  const expected = await hmacSha256Hex(secret, manifest);
  return timingSafeEqual(expected.toLowerCase(), v1.toLowerCase());
}

/**
 * Consulta un pago directamente en la API oficial de Mercado Pago.
 */
export async function fetchMercadoPagoPayment(env: Env, paymentId: string): Promise<MpPaymentResponse> {
  const token = env.MP_ACCESS_TOKEN?.trim();
  if (!token) {
    throw new Error('MP_ACCESS_TOKEN no configurado');
  }

  const res = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!res.ok) {
    throw new Error(`No se pudo consultar el pago ${paymentId} en Mercado Pago (${res.status})`);
  }

  return (await res.json()) as MpPaymentResponse;
}
