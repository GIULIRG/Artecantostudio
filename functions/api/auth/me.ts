import { json } from '../../lib/http.ts';
import { getSession } from '../../lib/session.ts';
import { DEFAULT_COURSE_ID, type Env } from '../../lib/types.ts';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const session = await getSession(env, request);
  if (!session) {
    return json({ authenticated: false, user: null, enrolled: false, csrfToken: null });
  }

  const enrollment = await env.DB.prepare(
    'SELECT estado FROM enrollments WHERE user_id = ? AND course_id = ?'
  )
    .bind(session.user.id, DEFAULT_COURSE_ID)
    .first<{ estado: string }>();

  const enrolled = session.user.rol === 'admin' || enrollment?.estado === 'active';

  const headers: HeadersInit = {};
  if (session.renewedCookie) {
    headers['Set-Cookie'] = session.renewedCookie;
  }

  return json(
    {
      authenticated: true,
      user: session.user,
      enrolled,
      csrfToken: session.csrfToken,
    },
    200,
    headers
  );
};
