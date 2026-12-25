/*
 * Storage. Three back-ends with the same API (put / putMany / remove / saveSettings):
 *  - 'db'    : the claude.ai artifact database, private to the signed-in user (data/users/<uid>/app/...)
 *  - 'cloud' : Cloudflare D1 through /api (js/cloud.js), shared by the business's users, with a full offline copy here
 *  - 'local' : this browser's localStorage (key beauty-supplies-v1), first filled from data/seed.json
 * Records are always written whole; derived numbers are never stored.
 */
import { S, KINDS, clone, sleep } from './core.js';
import { toast } from './ui.js';
import { invalidate } from './calc.js';
import { startCloud, enqueue, enqueueSettings, sync } from './cloud.js';

export const LS_KEY = 'beauty-supplies-v1';
export const runtime = { downloads: null, embedded: window.parent !== window };

let refs = null;

/* ---------- change notification (render is scheduled once per frame) ---------- */
const listeners = new Set();
export const onChange = fn => listeners.add(fn);
let frame = 0;
export function changed() {
  invalidate();
  if (frame) return;
  frame = requestAnimationFrame(() => { frame = 0; listeners.forEach(f => f()); });
}

/* ---------- local back-end ---------- */
function readLocal() {
  try { return JSON.parse(localStorage.getItem(LS_KEY) || 'null'); } catch (e) { return null; }
}
function applyData(d) {
  KINDS.forEach(k => { S[k] = Array.isArray(d[k]) ? d[k].filter(r => r && r.id) : []; });
  S.settings = { ...S.settings, ...(d.settings || {}) };
}
function saveLocal() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(snapshotAll())); }
  catch (e) { toast('تعذّر الحفظ على هذا الجهاز: مساحة المتصفح ممتلئة أو محظورة'); }
}
export function snapshotAll() {
  const o = { app: 'pro-laser-medical', version: 2, exportedAt: new Date().toISOString(), settings: S.settings };
  KINDS.forEach(k => { o[k] = S[k]; });
  return o;
}

/* ---------- write API ---------- */
function upsert(kind, rec) {
  const arr = S[kind];
  const i = arr.findIndex(r => r.id === rec.id);
  if (i >= 0) arr[i] = rec; else arr.push(rec);
}
export async function put(kind, rec) {
  rec = clone(rec);
  upsert(kind, rec);
  changed();
  if (S.mode === 'db') {
    try { await refs[kind].doc(rec.id).set(rec); }
    catch (e) { toast('لم يُحفظ التغيير، تحقق من الاتصال وحاول مجدداً'); }
  } else if (S.mode === 'cloud') enqueue(kind, rec.id, rec);
  else saveLocal();
}
/** Bulk upsert (imports). onProgress(done, total) is called during database writes. */
export async function putMany(kind, recs, onProgress) {
  recs = recs.map(clone);
  recs.forEach(r => upsert(kind, r));
  changed();
  if (S.mode === 'cloud') { recs.forEach(r => enqueue(kind, r.id, r)); if (onProgress) onProgress(recs.length, recs.length); return 0; }
  if (S.mode !== 'db') { saveLocal(); return 0; }
  let failed = 0;
  for (let i = 0; i < recs.length; i++) {
    try { await refs[kind].doc(String(recs[i].id)).set(recs[i]); } catch (e) { failed++; }
    if (onProgress) onProgress(i + 1, recs.length);
  }
  return failed;
}
export async function remove(kind, id) {
  S[kind] = S[kind].filter(r => r.id !== id);
  changed();
  if (S.mode === 'db') {
    try { await refs[kind].doc(id).delete(); }
    catch (e) { toast('لم يُحذف السجل، حاول مجدداً'); }
  } else if (S.mode === 'cloud') enqueue(kind, id, null);
  else saveLocal();
}
export async function saveSettings() {
  changed();
  if (S.mode === 'db') {
    try { await refs.settings.set(clone(S.settings)); }
    catch (e) { toast('لم تُحفظ الإعدادات'); }
  } else if (S.mode === 'cloud') enqueueSettings(clone(S.settings));
  else saveLocal();
}
export function setList(k, arr) {
  S.settings = { ...S.settings, lists: { ...(S.settings.lists || {}), [k]: arr } };
  return saveSettings();
}

/** Merges a backup (same shape as seed.json): records with the same id are replaced. */
export async function importData(d, onProgress) {
  const total = KINDS.reduce((s, k) => s + (Array.isArray(d[k]) ? d[k].length : 0), 0);
  let done = 0, failed = 0;
  if (d.settings) {
    S.settings = { ...S.settings, ...d.settings };
    await saveSettings();
  }
  for (const k of KINDS) {
    const recs = (d[k] || []).filter(r => r && r.id);
    const base = done;
    failed += await putMany(k, recs, n => onProgress && onProgress(base + n, total));
    done += recs.length;
  }
  S.remoteEmpty = false;
  changed();
  if (S.mode === 'cloud') await sync();
  return { total, failed };
}

/** Data saved by the browser-only version on this device, to move it into the database once. */
export function readLocalData() {
  const d = readLocal();
  return d && KINDS.some(k => Array.isArray(d[k]) && d[k].length) ? d : null;
}

export async function loadSeed() {
  const r = await fetch('data/seed.json', { cache: 'no-store' });
  if (!r.ok) throw new Error('seed ' + r.status);
  return r.json();
}

/* ---------- start-up ---------- */
export async function init() {
  // Inside claude.ai the runtime appears shortly after load; elsewhere it never does.
  let tries = 0;
  while (runtime.embedded && !(window.claude && window.claude.use) && tries < 30) { await sleep(100); tries++; }
  if (!(window.claude && window.claude.use)) {
    // Hosted with the API (Cloudflare Pages + D1): shared database. Plain static hosting: this browser only.
    if (/^https?:$/.test(location.protocol) && await startCloud(changed)) return;
    return useLocal();
  }

  let db = null, user = null;
  try {
    [db, user, runtime.downloads] = await Promise.all(['db', 'user', 'downloads'].map(n => window.claude.use(n).catch(() => null)));
  } catch (e) { /* fall through */ }
  if (!db || !user) return useLocal();
  let uid = null;
  try { uid = await user.id(); } catch (e) { /* signed out */ }
  if (!uid) return useLocal();

  const base = db.doc('data/users/' + uid + '/app');
  refs = { settings: base };
  KINDS.forEach(k => { refs[k] = base.collection(k); });
  S.mode = 'db';

  let pending = KINDS.length + 1, anyCached = false;
  const timer = setTimeout(() => { if (pending > 0) { S.loadErr = true; changed(); } }, 10000);
  const firstDone = () => {
    pending--;
    if (pending <= 0) {
      clearTimeout(timer);
      S.ready = true; S.loadErr = false;
      S.remoteEmpty = !anyCached && KINDS.every(k => !S[k].length);
    }
    changed();
  };
  KINDS.forEach(k => {
    let first = true;
    refs[k].onSnapshot(snap => {
      S[k] = snap.docs.map(d => ({ ...d.data() }));
      if (S[k].length) S.remoteEmpty = false;
      if (first) { first = false; if (snap.metadata && snap.metadata.fromCache) anyCached = true; firstDone(); }
      else changed();
    }, () => toast('انقطع الاتصال بقاعدة البيانات، أعد فتح الصفحة'));
  });
  let firstS = true;
  base.onSnapshot(s => {
    if (s.exists) S.settings = { ...S.settings, ...s.data() };
    if (firstS) { firstS = false; firstDone(); } else changed();
  }, () => { if (firstS) { firstS = false; firstDone(); } });
}

async function useLocal() {
  S.mode = 'local';
  const d = readLocal();
  if (d) applyData(d);
  else {
    // The hosted copy ships without data/seed.json (customer phone numbers): start empty and offer a restore.
    try { applyData(await loadSeed()); saveLocal(); } catch (e) { S.remoteEmpty = true; }
  }
  // Keep several open tabs in step.
  window.addEventListener('storage', e => {
    if (e.key !== LS_KEY || !e.newValue) return;
    try { applyData(JSON.parse(e.newValue)); changed(); } catch (_) { /* ignore */ }
  });
  S.ready = true;
  changed();
}
