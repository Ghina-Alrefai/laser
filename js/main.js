/* Entry point: rendering, navigation and global event delegation (data-act / data-go). */
import { S, UI, VIEWS, KINDS, L, $, $$, esc, today, clone, byId } from './core.js';
import { init, onChange, put, remove, saveSettings, setList, importData, snapshotAll, readLocalData, runtime } from './store.js';
import { cloud, sync, login, logout, retryStart } from './cloud.js';
import { bindDialog, closeDlg, dlgOpen, toast, ask, saveFile, copyText } from './ui.js';
import { vHome, vCenters, vEngineers, vStock, vMoves, vPartners, vReports, vPrefs, vLogin, vNoConnection } from './views.js';
import { vAnalysis } from './analysis.js';
import { centerForm, centerView, engForm, engView, prodForm, partnerForm, capForm } from './forms.js';
import { txForm, addLine, recalc, onLineProduct, onPriceType, onCurChange, onAmountMode, exRate, updDebt, invoiceText } from './txform.js';
import { excelMenu, exportKind, templateKind, importFile } from './excel.js';

const VIEW_FN = { home: vHome, centers: vCenters, engineers: vEngineers, stock: vStock, moves: vMoves, partners: vPartners, reports: vReports, analysis: vAnalysis, prefs: vPrefs };

/* ---------- navigation ---------- */
function buildNav() {
  $('#nav').innerHTML = `<div class="brand" id="brandName"></div>` + VIEWS.map(([id, label, icon]) => `<button type="button" data-go="${id}"><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>${label}</button>`).join('');
}
const viewFromHash = () => { const v = location.hash.slice(1); return VIEWS.some(x => x[0] === v) ? v : 'home'; };
function go(v) {
  if (UI.view !== v) { UI.q = ''; }
  UI.view = v;
  if (location.hash !== '#' + v) location.hash = v;
  render();
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', () => { const v = viewFromHash(); if (v !== UI.view) { UI.view = v; UI.q = ''; render(); } });

/* ---------- render ---------- */
function render() {
  $$('#nav button').forEach(b => b.setAttribute('aria-current', b.dataset.go === UI.view ? 'page' : 'false'));
  const biz = esc(S.settings.biz || 'إدارة العمل');
  $('#brandName').innerHTML = `<div class="logo" role="img" aria-label="Pro Laser Medical"></div><div class="bn">${biz}</div><small>مستهلكات مراكز التجميل</small>`;
  $('#tbBiz').innerHTML = `<b>${biz}</b>مستهلكات مراكز التجميل`;
  const m = $('#main');
  if (S.mode === 'pending' || (!S.ready && !S.loadErr)) { m.innerHTML = '<div class="loading">جاري تحميل البيانات…</div>'; return; }

  // Cloud: sign-in page, or "connect once" when there is no copy on this device yet.
  const gate = S.mode === 'cloud' && (cloud.needLogin ? 'login' : cloud.noCache ? 'offline' : '');
  document.body.classList.toggle('gated', !!gate);
  if (gate === 'login') { if (!$('#loginForm')) m.innerHTML = vLogin(); return; }
  if (gate === 'offline') { m.innerHTML = vNoConnection(); return; }

  // Keep focus and caret in the search box across re-renders.
  const a = document.activeElement;
  const keep = a && m.contains(a) && a.id ? { id: a.id, s: a.selectionStart, e: a.selectionEnd } : null;
  const y = window.scrollY;

  let notice = '';
  if (S.loadErr) notice = '<div class="notice">تأخر تحميل البيانات. تحقق من الاتصال بالإنترنت ثم أعد فتح الصفحة.</div>';
  else if (S.mode === 'cloud' && !cloud.online) notice = `<div class="notice">لا يوجد اتصال بالإنترنت. تعمل الآن على النسخة المحفوظة في هذا الجهاز${cloud.pending ? `، و<span class="num">${cloud.pending}</span> تغيير بانتظار الرفع` : ''}. تُرفع التغييرات تلقائياً عند عودة الاتصال. <button class="btn link" data-act="sync-now">إعادة المحاولة</button></div>`;
  else if (S.mode === 'cloud' && cloud.error && cloud.error !== 'local-full') notice = '<div class="notice">تعذّرت المزامنة مع قاعدة البيانات. التغييرات محفوظة على هذا الجهاز. <button class="btn link" data-act="sync-now">إعادة المحاولة</button></div>';
  else if (S.mode === 'cloud' && cloud.error === 'local-full') notice = '<div class="notice">مساحة التخزين في هذا المتصفح ممتلئة: قد لا يعمل التطبيق دون إنترنت على هذا الجهاز.</div>';
  else if (S.mode === 'local' && !runtime.embedded && !localStorage.getItem('plm-hide-local-note')) notice = '<div class="notice">البيانات محفوظة على هذا المتصفح. نزّل نسخة احتياطية من الإعدادات بانتظام. <button class="btn link" data-act="hide-note">حسناً</button></div>';
  m.innerHTML = notice + (VIEW_FN[UI.view] || vHome)();

  if (keep) {
    const n = document.getElementById(keep.id);
    if (n) { n.focus({ preventScroll: true }); try { if (keep.s != null) n.setSelectionRange(keep.s, keep.e); } catch (_) { /* not a text input */ } }
  }
  if (Math.abs(window.scrollY - y) > 1) window.scrollTo(0, y);
}
onChange(render);
// The analysis chart is drawn at the screen width: redraw it after a resize.
let resizeTimer = 0, lastW = window.innerWidth;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (UI.view === 'analysis' && window.innerWidth !== lastW) render(); lastW = window.innerWidth; }, 200);
});

/* ---------- actions ---------- */
async function confirmDel(msg, fn) {
  if (await ask({ title: 'تأكيد الحذف', msg, ok: 'حذف', danger: true })) { fn(); closeDlg(); }
}
const usedIn = (pred) => S.txns.filter(pred).length;

const ACTIONS = {
  close: () => closeDlg(),
  'hide-note': () => { try { localStorage.setItem('plm-hide-local-note', '1'); } catch (_) { /* ignore */ } render(); },
  'center-new': () => centerForm(),
  'center-edit': ({ id }) => centerForm(byId('centers', id)),
  'center-view': ({ id }) => centerView(id),
  'center-del': ({ id }) => {
    const n = usedIn(t => t.centerId === id || t.forCenterId === id);
    confirmDel(n ? `لهذا المركز ${n} حركة. تبقى في السجل لكن باسم «مركز محذوف». هل تريد الحذف؟` : 'حذف هذا المركز نهائياً؟', () => { remove('centers', id); toast('حُذف المركز'); });
  },
  'eng-new': () => engForm(),
  'eng-edit': ({ id }) => engForm(byId('engineers', id)),
  'eng-view': ({ id }) => engView(id),
  'eng-del': ({ id }) => {
    const n = usedIn(t => t.engId === id);
    confirmDel(n ? `لهذا المهندس ${n} حركة. تبقى في السجل لكن باسم «مهندس محذوف». هل تريد الحذف؟` : 'حذف هذا المهندس نهائياً؟', () => { remove('engineers', id); toast('حُذف المهندس'); });
  },
  'prod-new': () => prodForm(),
  'prod-edit': ({ id }) => prodForm(byId('products', id)),
  'prod-del': ({ id }) => {
    const n = usedIn(t => (t.items || []).some(it => it.pid === id));
    confirmDel(n ? `هذه المادة موجودة في ${n} فاتورة. ستبقى الفواتير لكن باسم «مادة محذوفة». هل تريد الحذف؟` : 'حذف هذه المادة من المخزون؟', () => { remove('products', id); toast('حُذفت المادة'); });
  },
  'partner-new': () => partnerForm(),
  'partner-edit': ({ id }) => partnerForm(byId('partners', id)),
  'partner-del': ({ id }) => confirmDel('حذف الشريك وكل حركات رأس ماله؟', () => {
    S.capital.filter(c => c.partnerId === id).forEach(c => remove('capital', c.id));
    remove('partners', id); toast('حُذف الشريك');
  }),
  'cap-new': ({ id, type }) => capForm(null, id, type),
  'cap-edit': ({ id }) => { const c = byId('capital', id); if (c) capForm(c); },
  'cap-del': ({ id }) => confirmDel('حذف هذه الحركة؟', () => { remove('capital', id); toast('حُذفت الحركة'); }),
  'new-tx': ({ type, center, eng, supplier }) => txForm(type, null, { center, eng, supplier }),
  'tx-edit': ({ id }) => { const t = byId('txns', id); if (t) txForm(t.type, t); },
  'tx-del': ({ id }) => confirmDel('حذف هذه الحركة نهائياً؟', () => { remove('txns', id); toast('حُذفت الحركة'); }),
  'inv-copy': async ({ id }) => { const t = byId('txns', id); if (t) toast(await copyText(invoiceText(t)) ? 'نُسخت الفاتورة، الصقها في واتساب أو أي رسالة' : 'تعذّر النسخ'); },
  'line-add': ({ type }) => addLine(type),
  'list-add': ({ key }) => listAdd(key),
  'list-del': ({ key, i }) => listDel(key, +i),
  'list-ren': ({ key, i }) => listRen(key, +i),
  'xl-menu': ({ kind }) => excelMenu(kind),
  'xl-export': ({ kind }) => exportKind(kind),
  'xl-template': ({ kind }) => templateKind(kind),
  print: () => printReport(),
  export: () => doExport(),
  'sync-now': async () => { toast('جاري المزامنة…'); toast(await sync() ? 'تمت المزامنة' : 'تعذّرت المزامنة، تحقق من الاتصال'); },
  logout: () => doLogout(),
  'retry-start': async () => { if (!await retryStart()) toast('ما زال لا يوجد اتصال'); },
  'upload-local': () => uploadLocal()
};

document.addEventListener('click', e => {
  const g = e.target.closest('[data-go]');
  if (g) { if (dlgOpen()) closeDlg(); go(g.dataset.go); return; }
  const a = e.target.closest('[data-act]');
  if (!a) return;
  if (a.dataset.act === 'line-del') { lineDel(a); return; }
  const fn = ACTIONS[a.dataset.act];
  if (fn) { e.preventDefault(); fn(a.dataset); }
});

function lineDel(btn) {
  const l = btn.closest('.line');
  if ($$('#lines .line').length > 1) l.remove();
  else { l.querySelectorAll('input').forEach(i => { i.value = ''; }); l.querySelector('select').value = ''; }
  recalc();
}

document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'q') { UI.q = t.value; render(); return; }
  if (t.id === 'mq') { UI.mq = t.value; render(); return; }
  if (t.closest('#lines') || t.id === 'disc' || t.id === 'amount' || t.id === 'txRate') { recalc(); return; }
  if (t.id === 'exAmt' || t.id === 'exGot') { exRate(); return; }
  if (t.id === 'paid') { t.dataset.touched = '1'; recalc(); return; }
  if (t.id === 'supplier') updDebt();
});

const FILTERS = { govf: 'gov', mtype: 'mtype', mmonth: 'mmonth', mcur: 'mcur', rmonth: 'rmonth', agov: 'agov', adev: 'adev', aper: 'aper' };
document.addEventListener('change', e => {
  const t = e.target;
  if (t.classList.contains('lp')) { onLineProduct(t); return; }
  if (t.id === 'ptype') { onPriceType(); return; }
  if (t.id === 'txCur') { onCurChange(); return; }
  if (t.id === 'noItems') { onAmountMode(); return; }
  if (t.id === 'exFrom' || t.id === 'exTo') { exRate(); return; }
  if (FILTERS[t.id]) { UI[FILTERS[t.id]] = t.value; render(); return; }
  if (t.name === 'buyer') { $$('.bx').forEach(b => { b.hidden = b.dataset.bx !== t.value; }); updDebt(); return; }
  if (t.id === 'pCenter' || t.id === 'pEng' || t.id === 'supplier') { updDebt(); return; }
  if (t.id === 'importFile' && t.files[0]) { doImport(t.files[0]); t.value = ''; return; }
  if (t.id === 'xlFile' && t.files[0]) { const f = t.files[0]; t.value = ''; importFile(t.dataset.kind, f); }
});

document.addEventListener('submit', async e => {
  if (e.target.id === 'loginForm') {
    e.preventDefault();
    const f = e.target, btn = f.querySelector('[type=submit]'), err = $('#loginErr');
    const fd = Object.fromEntries(new FormData(f));
    btn.disabled = true; err.textContent = '';
    const r = await login(String(fd.user || '').trim(), String(fd.pass || ''));
    btn.disabled = false;
    if (!r.ok) { err.textContent = r.msg; f.pass.value = ''; f.pass.focus(); return; }
    render();
    return;
  }
  if (e.target.id !== 'prefsForm') return;
  e.preventDefault();
  const fd = Object.fromEntries(new FormData(e.target));
  const rate = Math.max(0, parseFloat(String(fd.rate).replace(/,/g, '')) || 0);
  S.settings = { ...S.settings, biz: fd.biz.trim(), cur: fd.cur, cur2: fd.cur2, rate };
  saveSettings();
  toast('حُفظت الإعدادات');
});

document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.dataset && e.target.dataset.addkey) { e.preventDefault(); listAdd(e.target.dataset.addkey); }
});

/* ---------- editable lists ---------- */
function listAdd(k) {
  const inp = $('#add_' + k);
  const v = (inp?.value || '').trim();
  if (!v) { inp?.focus(); return; }
  const arr = L(k).slice();
  if (arr.includes(v)) { toast('«' + v + '» موجود مسبقاً'); return; }
  arr.push(v);
  setList(k, arr);
  toast('أُضيف «' + v + '»');
  setTimeout(() => $('#add_' + k)?.focus(), 30);
}
async function listDel(k, i) {
  const arr = L(k).slice(), v = arr[i];
  if (v == null) return;
  if (!await ask({ title: 'حذف من القائمة', msg: 'حذف «' + v + '» من القائمة؟ السجلات السابقة تحتفظ بقيمتها.', ok: 'حذف', danger: true })) return;
  arr.splice(i, 1);
  setList(k, arr);
  toast('حُذف «' + v + '»');
}
async function listRen(k, i) {
  const arr = L(k).slice(), old = arr[i];
  if (old == null) return;
  const v = await ask({ title: 'تعديل الاسم', msg: 'يتعدّل الاسم أيضاً في كل السجلات التي تستخدمه.', ok: 'حفظ', input: old });
  if (!v || v === old) return;
  if (arr.includes(v)) { toast('الاسم موجود مسبقاً'); return; }
  arr[i] = v;
  setList(k, arr);
  if (k === 'prodCats') S.products.filter(p => p.category === old).forEach(p => put('products', { ...clone(p), category: v }));
  if (k === 'units') S.products.filter(p => p.unit === old).forEach(p => put('products', { ...clone(p), unit: v }));
  if (k === 'expCats') S.txns.filter(t => t.type === 'expense' && t.category === old).forEach(t => put('txns', { ...clone(t), category: v }));
  if (k === 'devices') S.centers.filter(c => (c.devices || []).includes(old)).forEach(c => {
    const q = { ...(c.devQty || {}) };
    if (q[old]) { q[v] = q[old]; delete q[old]; }
    put('centers', { ...clone(c), devices: c.devices.map(x => x === old ? v : x), devQty: q });
  });
  toast('عُدّل الاسم في القائمة والسجلات');
}

/* ---------- backup, restore, seed ---------- */
async function doExport() {
  if (await saveFile('backup-' + today() + '.json', JSON.stringify(snapshotAll(), null, 1), 'application/json')) toast('حُفظت النسخة الاحتياطية');
}
async function runImport(d, label) {
  toast('جاري ' + label + '…');
  const { total, failed } = await importData(d, (n, t) => { if (n % 25 === 0 || n === t) toast(`جاري ${label}… ${n} من ${t}`); });
  toast(failed ? `اكتملت ${label} مع ${failed} سجل لم يُحفظ. أعد المحاولة.` : `تمت ${label}: ${total} سجل`);
}
async function doImport(file) {
  let d;
  try { d = JSON.parse(await file.text()); } catch (e) { toast('الملف غير صالح'); return; }
  if (!d || !KINDS.some(k => Array.isArray(d[k]))) { toast('الملف لا يحتوي بيانات التطبيق'); return; }
  const count = KINDS.reduce((s, k) => s + (Array.isArray(d[k]) ? d[k].length : 0), 0);
  if (!await ask({ title: 'استعادة نسخة احتياطية', msg: `استعادة ${count} سجل من الملف؟ السجلات الموجودة بنفس المعرّف ستُستبدل.`, ok: 'استعادة' })) return;
  runImport(d, 'الاستعادة');
}
/* ---------- cloud account ---------- */
async function doLogout() {
  const msg = cloud.pending
    ? `يوجد ${cloud.pending} تغيير لم يُرفع بعد إلى قاعدة البيانات وسيضيع عند الخروج. اتصل بالإنترنت واضغط «مزامنة الآن» أولاً. هل تريد الخروج رغم ذلك؟`
    : 'تسجيل الخروج من هذا الجهاز؟ تُحذف النسخة المحفوظة عليه، وتبقى بياناتك كاملة في قاعدة البيانات.';
  if (!await ask({ title: 'تسجيل الخروج', msg, ok: 'خروج', danger: !!cloud.pending })) return;
  await logout();
  go('home');
}
/** Moves data saved by the old browser-only version on this device into the shared database. */
async function uploadLocal() {
  const d = readLocalData();
  if (!d) { toast('لا توجد بيانات قديمة على هذا المتصفح'); return; }
  const count = KINDS.reduce((s, k) => s + (Array.isArray(d[k]) ? d[k].length : 0), 0);
  if (!await ask({ title: 'رفع البيانات', msg: `رفع ${count} سجل محفوظ على هذا المتصفح إلى قاعدة البيانات؟`, ok: 'رفع' })) return;
  runImport(d, 'رفع البيانات');
}

/* ---------- report print / download ---------- */
async function printReport() {
  if (!runtime.embedded) { window.print(); return; }
  // Printing is blocked inside claude.ai: save a self-contained HTML copy instead.
  let css = '';
  try { css = await (await fetch('css/app.css')).text(); } catch (_) { /* unstyled fallback */ }
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc($('#main h1')?.textContent || 'تقرير')}</title>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap" rel="stylesheet"><style>${css.replace(/<\/style/gi, '')}</style></head>
<body><main style="max-width:900px;margin:0 auto;padding:24px"><h1>التقرير الشهري</h1>${$('#report')?.innerHTML || ''}</main></body></html>`;
  if (await saveFile('report-' + (UI.rmonth || today().slice(0, 7)) + '.html', html, 'text/html')) toast('حُفظ التقرير، افتحه واطبعه من المتصفح');
}

/* ---------- start ---------- */
/** Loads the web font without blocking the first paint: on a slow or cut connection the app opens at once in a system font. */
function loadFont() {
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = 'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@300;400;500;600;700&display=swap';
  document.head.appendChild(l);
}

function start() {
  loadFont();
  buildNav();
  bindDialog();
  UI.view = viewFromHash();
  render();
  init().catch(() => { S.mode = 'local'; S.loadErr = true; render(); });
  if ('serviceWorker' in navigator && !runtime.embedded && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register('sw.js').catch(() => { /* offline support is optional */ });
  }
}
start();
