import { json } from '../lib/http.ts';
import type { Env } from '../lib/types.ts';

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  return json({
    turnstileSiteKey: env.TURNSTILE_SITE_KEY?.trim() || '',
  });
};
