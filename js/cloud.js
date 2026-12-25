/*
 * Cloud back-end: Cloudflare Pages Functions + D1 (functions/api/*).
 * Offline first: the app always works on a full copy kept in this browser (localStorage CACHE_KEY).
 * Every change goes into a queue that is uploaded when there is a connection; other devices'
 * changes are pulled every minute, when the tab comes back to the front, and when the connection returns.
 */
import { S, KINDS } from './core.js';

const CACHE_KEY = 'plm-cloud-v1';
const OVERLAP = 2 * 60 * 1000;     // re-read the last 2 minutes on each pull: covers writes still committing
const BATCH = 150;                 // changes per upload (server max 200)
const SETTINGS_ID = 'app';

/** Sync state shown in the UI. */
export const cloud = { user: '', online: true, pending: 0, lastSync: 0, needLogin: false, noCache: false, error: '' };

let since = 0, seq = 0, syncing = null, again = false, flushTimer = 0, started = false;
const queue = new Map();           // 'kind/id' → {kind, id, data, seq}; data null = delete
let notify = () => {};
let defaults = null;

/* ---------- local copy ---------- */
function saveCache() {
  cloud.pending = queue.size;
  const data = { settings: S.settings };
  KINDS.forEach(k => { data[k] = S[k]; });
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ v: 1, user: cloud.user, since, lastSync: cloud.lastSync, seq, data, queue: [...queue.values()] }));
  } catch (e) { cloud.error = 'local-full'; }
}
function loadCache() {
  let c = null;
  try { c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); } catch (e) { /* ignore */ }
  if (!c || c.v !== 1 || !c.data) return false;
  KINDS.forEach(k => { S[k] = Array.isArray(c.data[k]) ? c.data[k] : []; });
  S.settings = { ...defaults, ...(c.data.settings || {}) };
  since = c.since || 0; seq = c.seq || 0;
  cloud.user = c.user || ''; cloud.lastSync = c.lastSync || 0;
  (c.queue || []).forEach(e => queue.set(e.kind + '/' + e.id, e));
  cloud.pending = queue.size;
  return true;
}
export const hasCache = () => !!localStorage.getItem(CACHE_KEY);

/* ---------- requests ---------- */
async function api(path, { method = 'GET', body } = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 25000);
  try {
    const r = await fetch(path, {
      method, credentials: 'same-origin', cache: 'no-store', signal: ctl.signal,
      headers: body ? { 'content-type': 'application/json', 'x-plm': '1' } : { 'x-plm': '1' },
      body: body ? JSON.stringify(body) : undefined
    });
    const isJson = (r.headers.get('content-type') || '').includes('application/json');
    return { status: r.status, json: isJson ? await r.json().catch(() => null) : null, isJson };
  } finally { clearTimeout(timer); }
}

/* ---------- applying server changes ---------- */
function applyRecord(r) {
  if (queue.has(r.kind + '/' + r.id)) return;   // our own newer change is still waiting to upload
  if (r.kind === 'settings') {
    if (r.id === SETTINGS_ID && r.data) S.settings = { ...defaults, ...r.data };
    return;
  }
  if (!KINDS.includes(r.kind)) return;
  const arr = S[r.kind], i = arr.findIndex(x => x.id === r.id);
  if (r.deleted || !r.data) { if (i >= 0) arr.splice(i, 1); return; }
  if (i >= 0) arr[i] = r.data; else arr.push(r.data);
}

async function push() {
  while (queue.size) {
    const batch = [...queue.values()].sort((a, b) => a.seq - b.seq).slice(0, BATCH);
    const r = await api('/api/sync', { method: 'POST', body: { changes: batch.map(({ kind, id, data }) => ({ kind, id, data })) } });
    if (r.status === 401) { cloud.needLogin = true; return false; }
    if (r.status !== 200) { cloud.error = 'push-' + r.status; return false; }
    // Remove only what was sent: a record changed again meanwhile keeps its newer entry.
    batch.forEach(e => { const k = e.kind + '/' + e.id; if (queue.get(k)?.seq === e.seq) queue.delete(k); });
    saveCache();
  }
  return true;
}

async function pull() {
  const first = since === 0;
  let next = null, now = 0, got = 0;
  do {
    const qs = next ? `since=${since}&u=${next.u}&k=${encodeURIComponent(next.k)}&i=${encodeURIComponent(next.i)}` : `since=${since}`;
    const r = await api('/api/sync?' + qs);
    if (r.status === 401) { cloud.needLogin = true; return false; }
    if (r.status !== 200 || !r.json) { cloud.error = 'pull-' + r.status; return false; }
    if (!now) now = r.json.now;
    r.json.records.forEach(applyRecord);
    got += r.json.records.length;
    next = r.json.more ? r.json.next : null;
  } while (next);
  since = Math.max(0, now - OVERLAP);
  if (first) S.remoteEmpty = got === 0 && !queue.size && KINDS.every(k => !S[k].length);
  else if (got) S.remoteEmpty = false;
  return true;
}

/** Uploads waiting changes, then downloads other devices' changes. Safe to call any time. */
export function sync() {
  if (syncing) { again = true; return syncing; }
  if (cloud.needLogin || !started) return Promise.resolve(false);
  syncing = (async () => {
    let ok = false;
    try {
      ok = await push() && await pull();
      cloud.online = true;
      if (ok) { cloud.lastSync = Date.now(); cloud.error = ''; }
    } catch (e) {
      cloud.online = false;           // network error or timeout: keep working on the local copy
    }
    saveCache();
    notify();
    return ok;
  })().finally(() => {
    syncing = null;
    if (again) { again = false; sync(); }
  });
  return syncing;
}

/* ---------- writes (called by store.js) ---------- */
export function enqueue(kind, id, data) {
  queue.set(kind + '/' + id, { kind, id: String(id), data: data == null ? null : data, seq: ++seq });
  saveCache();
  clearTimeout(flushTimer);
  flushTimer = setTimeout(sync, 600);
}
export const enqueueSettings = settings => enqueue('settings', SETTINGS_ID, settings);

/* ---------- sign in / out ---------- */
export async function login(user, pass) {
  let r;
  try { r = await api('/api/login', { method: 'POST', body: { user, pass } }); }
  catch (e) { return { ok: false, msg: 'لا يوجد اتصال بالإنترنت. حاول مجدداً.' }; }
  if (r.status === 200 && r.json) {
    cloud.user = r.json.user; cloud.needLogin = false; cloud.noCache = false; cloud.online = true;
    saveCache();
    await sync();
    return { ok: true };
  }
  if (r.status === 429) return { ok: false, msg: `محاولات كثيرة خاطئة. حاول بعد ${r.json?.minutes || 15} دقيقة.` };
  if (r.status === 401) return { ok: false, msg: 'اسم المستخدم أو كلمة السر غير صحيحة.' };
  return { ok: false, msg: 'تعذّر تسجيل الدخول، حاول مجدداً.' };
}
/** Signs out and removes this device's copy. Changes not uploaded yet are lost: callers warn first. */
export async function logout() {
  try { await api('/api/logout', { method: 'POST' }); } catch (e) { /* offline: the cookie is cleared server-side later */ }
  queue.clear(); since = 0; seq = 0;
  try { localStorage.removeItem(CACHE_KEY); } catch (e) { /* ignore */ }
  KINDS.forEach(k => { S[k] = []; });
  S.settings = { ...defaults };
  cloud.user = ''; cloud.lastSync = 0; cloud.pending = 0; cloud.needLogin = true;
  notify();
}

/* ---------- start-up ---------- */
/**
 * Returns false when this server has no API (plain static hosting, `npx serve`): the caller then
 * uses the browser-only back-end. Otherwise sets S.mode = 'cloud' and returns true.
 */
export async function startCloud(onChange) {
  notify = onChange;
  defaults = { ...S.settings };
  const cached = loadCache();
  let r = null;
  try { r = await api('/api/me'); } catch (e) { /* offline */ }

  if (r && (!r.isJson || r.status === 404)) {
    if (!cached) return false;            // no API here and nothing synced before: browser-only mode
    r = null;                             // API temporarily missing: keep working on the copy
  }
  S.mode = 'cloud';
  started = true;
  if (!r) { cloud.online = false; cloud.noCache = !cached; }
  else if (r.status === 401) cloud.needLogin = true;
  else if (r.status === 200 && r.json) { cloud.user = r.json.user; cloud.online = true; }
  else cloud.online = false;
  S.ready = true;
  onChange();

  if (cloud.online && !cloud.needLogin) sync();
  // Keep in step: every minute while visible, on return to the tab, and when the connection comes back.
  setInterval(() => { if (document.visibilityState === 'visible') sync(); }, 60000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync(); });
  window.addEventListener('online', () => sync());
  // Another tab of the app saved: take its copy (data and waiting changes) so neither overwrites the other.
  window.addEventListener('storage', e => {
    if (e.key !== CACHE_KEY) return;
    queue.clear();
    if (e.newValue) loadCache(); else { KINDS.forEach(k => { S[k] = []; }); cloud.needLogin = true; }
    notify();
  });
  return true;
}

/** Retry after "no connection on first start". */
export async function retryStart() {
  let r = null;
  try { r = await api('/api/me'); } catch (e) { return false; }
  cloud.online = true; cloud.noCache = false;
  if (r.status === 401) cloud.needLogin = true;
  else if (r.status === 200 && r.json) { cloud.user = r.json.user; await sync(); }
  notify();
  return true;
}
