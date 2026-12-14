import { json } from './lib/http.ts';
import { getSession, verifyCsrfToken } from './lib/session.ts';
import type { Env } from './lib/types.ts';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export const onRequest: PagesFunction<Env> = async (context) => {
  const { request, env, next } = context;
  const url = new URL(request.url);

  // Solo interceptamos rutas /api/*
  if (!url.pathname.startsWith('/api/')) {
    return next();
  }

  // Protección CSRF para todos los métodos que modifican estado (excepto webhooks externos firmados con HMAC)
  const isWebhook = url.pathname.startsWith('/api/webhooks/');
  if (!SAFE_METHODS.has(request.method.toUpperCase()) && !isWebhook) {
    const origin = request.headers.get('Origin');
    if (origin && origin !== url.origin) {
      return json({ error: 'Origen no permitido.' }, 403);
    }

    const secFetchSite = request.headers.get('Sec-Fetch-Site');
    if (secFetchSite && !['same-origin', 'same-site', 'none'].includes(secFetchSite)) {
      return json({ error: 'Solicitud bloqueada por política CSRF.' }, 403);
    }

    // Si hay sesión activa, exigimos además el token CSRF derivado de la sesión
    const session = await getSession(env, request);
    if (session) {
      const csrfHeader = request.headers.get('X-CSRF-Token');
      const csrfOk = await verifyCsrfToken(env, session.sessionHash, csrfHeader);
      if (!csrfOk) {
        return json({ error: 'Token de seguridad inválido. Recargá la página e intentá de nuevo.' }, 403);
      }
    }
  }

  try {
    const response = await next();
    const headers = new Headers(response.headers);
    if (!headers.has('Cache-Control')) {
      headers.set('Cache-Control', 'no-store');
    }
    headers.set('X-Content-Type-Options', 'nosniff');
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  } catch (err) {
    console.error('[API Error]', url.pathname, err);
    return json({ error: 'Ocurrió un error interno. Intentá nuevamente en unos minutos.' }, 500);
  }
};
