/* POST /api/logout → ends this device's session. */
import { json, readCookie, sha256, sessionCookie, COOKIE } from '../../server/lib.js';

export async function onRequestPost({ request, env }) {
  const token = readCookie(request, COOKIE);
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE token = ?1').bind(await sha256(token)).run();
  return json({ ok: true }, 200, { 'set-cookie': sessionCookie('', new URL(request.url), 0) });
}
