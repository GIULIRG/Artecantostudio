import { json } from '../../lib/http.ts';
import { destroySession } from '../../lib/session.ts';
import type { Env } from '../../lib/types.ts';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const clearCookie = await destroySession(env, request);
  return json({ ok: true }, 200, { 'Set-Cookie': clearCookie });
};
