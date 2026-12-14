import type { Env } from './types.ts';

export async function verifyTurnstile(env: Env, token: string | undefined, remoteIp: string): Promise<boolean> {
  const secret = env.TURNSTILE_SECRET?.trim();
  // En desarrollo local sin TURNSTILE_SECRET configurado, permite pruebas locales
  if (!secret) {
    return true;
  }

  if (!token || !token.trim()) {
    return false;
  }

  try {
    const form = new URLSearchParams();
    form.set('secret', secret);
    form.set('response', token.trim());
    if (remoteIp) form.set('remoteip', remoteIp);

    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });

    if (!res.ok) return false;
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  } catch {
    return false;
  }
}
