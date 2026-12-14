import { toBase64Url } from './crypto.ts';
import type { Env } from './types.ts';

export const VIDEO_TOKEN_TTL_SECONDS = 600; // 10 minutos

export interface SignedStreamResult {
  token: string;
  iframeUrl: string;
  expiresAt: number;
}

/**
 * Genera un JWT RS256 firmado localmente con la signing key de Cloudflare Stream.
 * - Vence en 10 minutos (exp = now + 600)
 * - Bloquea descarga (downloadable: false)
 * - Nunca expone el ID de video sin firma
 */
export async function signCloudflareStreamVideo(
  env: Env,
  videoId: string,
  ttlSeconds = VIDEO_TOKEN_TTL_SECONDS
): Promise<SignedStreamResult> {
  const keyId = env.STREAM_SIGNING_KEY_ID?.trim();
  const jwkRaw = env.STREAM_SIGNING_KEY_JWK?.trim();

  if (!keyId || !jwkRaw) {
    throw new Error('STREAM_SIGNING_KEY_ID o STREAM_SIGNING_KEY_JWK no configurados');
  }

  // Cloudflare Stream entrega la clave privada JWK codificada en base64 (o JSON directo)
  const jwkJsonStr = jwkRaw.startsWith('{') ? jwkRaw : atob(jwkRaw);
  const jwk = JSON.parse(jwkJsonStr) as JsonWebKey;

  const privateKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const now = Math.floor(Date.now() / 1000);
  const exp = now + ttlSeconds;

  const header = {
    alg: 'RS256',
    kid: keyId,
  };

  const payload = {
    sub: videoId,
    kid: keyId,
    exp,
    nbf: now - 30,
    downloadable: false,
    accessRules: [
      {
        type: 'any',
        action: 'allow',
      },
    ],
  };

  const encodedHeader = toBase64Url(JSON.stringify(header));
  const encodedPayload = toBase64Url(JSON.stringify(payload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;

  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    privateKey,
    new TextEncoder().encode(signingInput)
  );

  const token = `${signingInput}.${toBase64Url(new Uint8Array(signature))}`;
  const subdomain = (env.STREAM_CUSTOMER_SUBDOMAIN || 'iframe.videodelivery.net')
    .replace(/^https?:\/\//, '')
    .replace(/\/+$/, '');

  const iframeUrl = `https://${subdomain}/${token}/iframe?preload=metadata&letterboxColor=transparent`;

  return {
    token,
    iframeUrl,
    expiresAt: exp,
  };
}

/**
 * Verifica que un token JWT de Stream no esté vencido (útil para auditorías y pruebas).
 */
export function isStreamTokenExpired(token: string, nowSeconds = Math.floor(Date.now() / 1000)): boolean {
  const parts = token.split('.');
  if (parts.length !== 3) return true;
  try {
    const padded = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const jsonStr = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
    const payload = JSON.parse(jsonStr) as { exp?: number };
    return typeof payload.exp !== 'number' || payload.exp <= nowSeconds;
  } catch {
    return true;
  }
}
