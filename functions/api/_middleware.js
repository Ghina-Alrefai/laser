/*
 * Runs before every /api/* request: refuses cross-site writes and requires a signed-in session
 * (except for /api/login).
 */
import { json, getSession, sessionCookie } from '../../server/lib.js';

const OPEN = new Set(['/api/login']);

export async function onRequest(ctx) {
  const { request, env } = ctx;
  const url = new URL(request.url);
  if (!env.DB) return json({ error: 'no-db' }, 503);

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    // Writes must come from the app itself: a custom header can't be sent cross-site without CORS,
    // and the session cookie is SameSite=Strict on top of that.
    const origin = request.headers.get('origin');
    if (request.headers.get('x-plm') !== '1' || (origin && origin !== url.origin)) return json({ error: 'forbidden' }, 403);
  }
  if (OPEN.has(url.pathname)) return ctx.next();

  const s = await getSession(request, env);
  if (!s) return json({ error: 'auth' }, 401);
  ctx.data.user = s.name;
  const res = await ctx.next();
  if (!s.renewed) return res;
  const out = new Response(res.body, res);
  out.headers.append('set-cookie', sessionCookie(s.token, url));
  return out;
}
