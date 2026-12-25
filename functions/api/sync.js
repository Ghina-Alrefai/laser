/*
 * Sync between devices.
 *  GET  /api/sync?since=<ms>[&u=&k=&i=]  → changes written after `since`, in pages of PAGE rows
 *       (u/k/i = the last row of the previous page). Deletes come back as {deleted: 1, data: null}.
 *  POST /api/sync {changes: [{kind, id, data}]}  → upserts (data = the whole record) or deletes (data = null).
 * The server stamps `updated` with its own clock; last write wins.
 */
import { json, KINDS } from '../../server/lib.js';

const PAGE = 1000;
const MAX_CHANGES = 200;
const MAX_RECORD = 256 * 1024;      // bytes of JSON per record
const MAX_BODY = 4 * 1024 * 1024;

export async function onRequestGet({ request, env }) {
  const now = Date.now();
  const q = new URL(request.url).searchParams;
  const since = Math.max(0, parseInt(q.get('since'), 10) || 0);
  const u = parseInt(q.get('u'), 10), k = q.get('k'), i = q.get('i');
  const cols = 'SELECT kind, id, data, updated, deleted FROM records';
  const stmt = Number.isFinite(u) && k != null && i != null
    ? env.DB.prepare(`${cols} WHERE updated > ?1 OR (updated = ?1 AND (kind > ?2 OR (kind = ?2 AND id > ?3))) ORDER BY updated, kind, id LIMIT ?4`).bind(u, k, i, PAGE)
    : env.DB.prepare(`${cols} WHERE updated > ?1 ORDER BY updated, kind, id LIMIT ?2`).bind(since, PAGE);
  const { results } = await stmt.all();
  const records = results.map(r => ({ kind: r.kind, id: r.id, updated: r.updated, deleted: r.deleted, data: r.data ? JSON.parse(r.data) : null }));
  const last = results[results.length - 1];
  return json({ now, records, more: results.length === PAGE, next: last ? { u: last.updated, k: last.kind, i: last.id } : null });
}

export async function onRequestPost({ request, env, data }) {
  const text = await request.text();
  if (text.length > MAX_BODY) return json({ error: 'too-large' }, 413);
  let body;
  try { body = JSON.parse(text); } catch (e) { return json({ error: 'bad-request' }, 400); }
  const changes = Array.isArray(body?.changes) ? body.changes : null;
  if (!changes || !changes.length || changes.length > MAX_CHANGES) return json({ error: 'bad-request' }, 400);

  const now = Date.now();
  const stmts = [];
  const upsert = 'INSERT INTO records (kind, id, data, updated, deleted, by) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ' +
    'ON CONFLICT(kind, id) DO UPDATE SET data = excluded.data, updated = excluded.updated, deleted = excluded.deleted, by = excluded.by';
  for (const c of changes) {
    const kind = c?.kind, id = c?.id;
    if (!KINDS.includes(kind) || typeof id !== 'string' || !id || id.length > 128 || /[\u0000-\u001f]/.test(id)) return json({ error: 'bad-record', id }, 400);
    if (c.data == null) { stmts.push(env.DB.prepare(upsert).bind(kind, id, null, now, 1, data.user)); continue; }
    if (typeof c.data !== 'object' || Array.isArray(c.data)) return json({ error: 'bad-record', id }, 400);
    if (kind !== 'settings' && c.data.id !== id) return json({ error: 'bad-record', id }, 400);
    const s = JSON.stringify(c.data);
    if (s.length > MAX_RECORD) return json({ error: 'record-too-large', id }, 413);
    stmts.push(env.DB.prepare(upsert).bind(kind, id, s, now, 0, data.user));
  }
  await env.DB.batch(stmts);   // all or nothing
  return json({ ok: true, now, count: stmts.length });
}
