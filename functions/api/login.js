/* POST /api/login {user, pass} → sets the session cookie. Temporary lock-out after repeated failures. */
import { json, pbkdf2, safeEqual, sha256, randomToken, sessionCookie, ITER, SESSION_MS } from '../../server/lib.js';

const LOCK_MS = 15 * 60 * 1000;
const LIMITS = { u: 5, ip: 20 };          // failures before a 15-minute lock, per user name / per IP
const DUMMY_SALT = '00'.repeat(16);      // unknown users still pay the hashing cost (no timing hint)

async function fail(env, key, limit, now) {
  const row = await env.DB.prepare('SELECT count, until FROM login_fail WHERE key = ?1').bind(key).first();
  const expired = row && row.until && row.until <= now;
  const count = !row || expired ? 1 : row.count + 1;
  const until = count >= limit ? now + LOCK_MS : 0;
  await env.DB.prepare('INSERT INTO login_fail (key, count, until) VALUES (?1, ?2, ?3) ON CONFLICT(key) DO UPDATE SET count = excluded.count, until = excluded.until')
    .bind(key, count, until).run();
}

export async function onRequestPost({ request, env }) {
  let body;
  try { body = await request.json(); } catch (e) { return json({ error: 'bad-request' }, 400); }
  const name = String(body?.user ?? '').trim().toLowerCase();
  const pass = String(body?.pass ?? '');
  if (!name || !pass || name.length > 64 || pass.length > 256) return json({ error: 'invalid' }, 401);

  const now = Date.now();
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  const keys = { u: 'u:' + name, ip: 'ip:' + ip };
  const { results } = await env.DB.prepare('SELECT until FROM login_fail WHERE key IN (?1, ?2) AND until > ?3').bind(keys.u, keys.ip, now).all();
  if (results.length) {
    const mins = Math.ceil((Math.max(...results.map(r => r.until)) - now) / 60000);
    return json({ error: 'locked', minutes: mins }, 429);
  }

  const user = await env.DB.prepare('SELECT name, salt, hash, iter FROM users WHERE name = ?1').bind(name).first();
  const hash = await pbkdf2(pass, user ? user.salt : DUMMY_SALT, user ? user.iter : ITER);
  if (!user || !safeEqual(hash, user.hash)) {
    await fail(env, keys.u, LIMITS.u, now);
    await fail(env, keys.ip, LIMITS.ip, now);
    return json({ error: 'invalid' }, 401);
  }

  const token = randomToken();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM login_fail WHERE key = ?1').bind(keys.u),
    env.DB.prepare('DELETE FROM sessions WHERE expires < ?1').bind(now),
    env.DB.prepare('INSERT INTO sessions (token, name, expires, created) VALUES (?1, ?2, ?3, ?4)').bind(await sha256(token), user.name, now + SESSION_MS, now)
  ]);
  return json({ user: user.name }, 200, { 'set-cookie': sessionCookie(token, new URL(request.url)) });
}
