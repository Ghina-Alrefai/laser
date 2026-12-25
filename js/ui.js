/* UI primitives: toast, the main dialog, in-page confirm/prompt, file saving. */
import { $, esc } from './core.js';
import { runtime } from './store.js';

/* ---------- toast ---------- */
let toastTimer = 0;
export function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
}

/* ---------- main dialog ---------- */
const dlg = () => $('#dlg');
let onSubmit = null;

/** Opens a form dialog. onSave(fd, form) may return false (or a promise of false) to keep it open. */
export function openDlg(title, body, { submit = 'حفظ', onSave = null, extra = '' } = {}) {
  onSubmit = onSave;
  dlg().innerHTML = `<form id="dlgForm" novalidate>
    <div class="dlg-head"><h2>${title}</h2><button type="button" class="close" data-act="close" aria-label="إغلاق">×</button></div>
    ${body}
    <div class="dlg-foot">${onSave ? `<button class="btn primary" type="submit">${submit}</button>` : ''}<button type="button" class="btn" data-act="close">إغلاق</button>${extra}</div>
  </form>`;
  show();
  focusFirst();
}
/** Opens a read-only dialog (details view). */
export function openView(html) {
  onSubmit = null;
  dlg().innerHTML = `<div class="body">${html}</div>`;
  show();
}
function show() { const d = dlg(); if (!d.open) d.showModal(); d.scrollTop = 0; }
function focusFirst() {
  // Focus the first field on wide screens only: on phones it would pop the keyboard over the form.
  if (!matchMedia('(min-width:700px)').matches) return;
  const f = dlg().querySelector('input:not([type=hidden]):not([type=checkbox]):not([type=radio]),select,textarea');
  if (f) f.focus();
}
export function closeDlg() { const d = dlg(); if (d.open) d.close(); d.innerHTML = ''; onSubmit = null; }
export const dlgOpen = () => dlg().open;

export function bindDialog() {
  const d = dlg();
  d.addEventListener('submit', async e => {
    e.preventDefault();
    if (!onSubmit) return;
    const btn = e.target.querySelector('[type=submit]');
    if (btn) btn.disabled = true;
    try {
      const fd = Object.fromEntries(new FormData(e.target));
      const r = await onSubmit(fd, e.target);
      if (r !== false) closeDlg();
    } finally { if (btn && btn.isConnected) btn.disabled = false; }
  });
  // Click on the backdrop closes the dialog.
  d.addEventListener('mousedown', e => { if (e.target === d) d._down = true; });
  d.addEventListener('click', e => { if (e.target === d && d._down) closeDlg(); d._down = false; });
  d.addEventListener('close', () => { onSubmit = null; });
}

/* ---------- in-page confirm / prompt (browser dialogs are blocked inside claude.ai) ---------- */
/**
 * ask({title, msg, ok, danger, input}) → Promise<boolean | string | null>
 * With `input` set (the default value), resolves to the trimmed text or null when cancelled.
 */
export function ask({ title = 'تأكيد', msg = '', ok = 'موافق', danger = false, input = null } = {}) {
  const a = $('#ask');
  return new Promise(resolve => {
    a.innerHTML = `<form method="dialog" class="body">
      <h2 style="margin-bottom:8px">${esc(title)}</h2>
      ${msg ? `<p class="muted" style="margin:0 0 14px">${esc(msg)}</p>` : ''}
      ${input !== null ? `<input id="askIn" value="${esc(input)}" autocomplete="off" style="margin-bottom:6px">` : ''}
      <div class="dlg-foot"><button class="btn ${danger ? 'danger' : 'primary'}" value="ok">${esc(ok)}</button><button class="btn" value="cancel" formnovalidate>إلغاء</button></div>
    </form>`;
    const done = () => {
      a.removeEventListener('close', done);
      const okd = a.returnValue === 'ok';
      if (input !== null) resolve(okd ? ($('#askIn')?.value || '').trim() : null);
      else resolve(okd);
      a.innerHTML = '';
    };
    a.returnValue = '';
    a.addEventListener('close', done);
    a.showModal();
    const inp = $('#askIn');
    if (inp) { inp.focus(); inp.select(); }
  });
}

/* ---------- saving files ---------- */
/** Saves a file through the claude.ai downloads capability, or a normal browser download elsewhere. */
export async function saveFile(filename, data, mime = 'application/octet-stream') {
  if (runtime.downloads) {
    try { await runtime.downloads.save({ filename, data }); return true; }
    catch (e) {
      if (e && e.code === 'declined') return false;
      toast('تعذّر حفظ الملف هنا. افتح التطبيق في المتصفح وحاول مجدداً.');
      return false;
    }
  }
  if (runtime.embedded) { toast('تنزيل الملفات غير متاح في هذه النافذة.'); return false; }
  try {
    const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return true;
  } catch (e) { toast('لم يُحفظ الملف'); return false; }
}

/** Copies text; returns true on success. Must be called from a click handler. */
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch (e) {
    try {
      const t = document.createElement('textarea');
      t.value = text; t.style.position = 'fixed'; t.style.opacity = '0';
      document.body.appendChild(t); t.select();
      const ok = document.execCommand('copy'); t.remove(); return ok;
    } catch (_) { return false; }
  }
}
