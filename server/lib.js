/*
 * Shared helpers for the Pages Functions in functions/api/.
 * Kept outside functions/ so they never become a route.
 */
export const KINDS = ['settings', 'centers', 'engineers', 'products', 'partners', 'capital', 'txns'];
export const ITER = 100000;            // PBKDF2 iterations (the Workers maximum)
export const COOKIE = 'plm_s';
const DAY = 864e5;
export const SESSION_MS = 90 * DAY;    // stay signed in for 90 days (sliding)
const RENEW_BELOW = 60 * DAY;

export const json = (obj, status = 200, headers = {}) => new Response(JSON.stringify(obj), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers }
});

const enc = new TextEncoder();
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const unhex = s => new Uint8Array((s.match(/../g) || []).map(h => parseInt(h, 16)));
export const sha256 = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
export const randomToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));

export async function pbkdf2(password, saltHex, iter) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unhex(saltHex), iterations: iter }, key, 256));
}
/** Constant-time string comparison. */
export function safeEqual(a, b) {
  a = String(a); b = String(b);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

export function readCookie(request, name) {
  const h = request.headers.get('cookie') || '';
  for (const part of h.split(/;\s*/)) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i) === name) return part.slice(i + 1);
  }
  return '';
}
export function sessionCookie(token, url, maxAgeMs = SESSION_MS) {
  const secure = url.protocol === 'https:' || url.hostname === 'localhost' ? '; Secure' : '';
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(maxAgeMs / 1000)}${secure}`;
}

/** The signed-in user for this request, or null. Renews sessions that are getting old. */
export async function getSession(request, env) {
  const token = readCookie(request, COOKIE);
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  const h = await sha256(token);
  const row = await env.DB.prepare('SELECT s.name AS name, s.expires AS expires FROM sessions s JOIN users u ON u.name = s.name WHERE s.token = ?1').bind(h).first();
  const now = Date.now();
  if (!row || row.expires < now) return null;
  let renewed = false;
  if (row.expires - now < RENEW_BELOW) {
    await env.DB.prepare('UPDATE sessions SET expires = ?2 WHERE token = ?1').bind(h, now + SESSION_MS).run();
    renewed = true;
  }
  return { name: row.name, token, renewed };
}
