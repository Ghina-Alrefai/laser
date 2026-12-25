/* Excel import / export for centers and products (SheetJS, loaded on first use from vendor/). */
import { S, GOVS, L, esc, num, rid, clone, norm, dateStr, today, devLabel } from './core.js';
import { derive } from './calc.js';
import { putMany, setList } from './store.js';
import { openDlg, closeDlg, toast, saveFile } from './ui.js';

const COLS = {
  centers: [
    ['name', 'اسم المركز', ['المركز', 'الاسم', 'اسم', 'name', 'center']],
    ['contact', 'المسؤول', ['الطبيب', 'اسم المسؤول', 'contact', 'doctor']],
    ['phone', 'الهاتف', ['رقم التواصل', 'رقم الهاتف', 'موبايل', 'جوال', 'رقم', 'phone', 'mobile', 'tel']],
    ['gov', 'المحافظة', ['محافظة', 'المدينة', 'gov', 'city']],
    ['area', 'المنطقة', ['الحي', 'المنطقة / الحي', 'area']],
    ['address', 'العنوان', ['العنوان التفصيلي', 'address']],
    ['devices', 'الأجهزة', ['اجهزة', 'devices', 'machines']],
    ['notes', 'ملاحظات', ['ملاحظة', 'notes']]
  ],
  products: [
    ['name', 'اسم المادة', ['المادة', 'الاسم', 'اسم', 'name', 'product']],
    ['category', 'الصنف', ['التصنيف', 'category']],
    ['unit', 'الوحدة', ['unit']],
    ['cost', 'سعر التكلفة', ['التكلفة', 'cost']],
    ['wprice', 'سعر الجملة', ['الجملة', 'جملة', 'wholesale']],
    ['price', 'سعر المفرق', ['المفرق', 'مفرق', 'السعر', 'retail', 'price']],
    ['openQty', 'الكمية الافتتاحية', ['الكمية', 'الكمية الحالية', 'qty', 'quantity']],
    ['minQty', 'حد التنبيه', ['الحد الادنى', 'تنبيه', 'min']],
    ['expiry', 'تاريخ الانتهاء', ['الانتهاء', 'الصلاحية', 'expiry']]
  ]
};
const TITLE = { centers: 'المراكز', products: 'المواد' };

const XLSX_SOURCES = ['vendor/xlsx.full.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'];
let xlsxPromise = null;
const loadScript = src => new Promise((res, rej) => {
  const s = document.createElement('script');
  s.src = src;
  s.onload = () => (window.XLSX ? res(window.XLSX) : rej(new Error('xlsx')));
  s.onerror = () => { s.remove(); rej(new Error('xlsx')); };
  document.head.appendChild(s);
});
/** Loads SheetJS from the bundled copy (works offline), else from the CDN. */
function loadXLSX() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  xlsxPromise = xlsxPromise || XLSX_SOURCES.reduce((p, src) => p.catch(() => loadScript(src)), Promise.reject(new Error('start')))
    .catch(e => { xlsxPromise = null; throw e; });
  return xlsxPromise;
}

/* ---------- menu ---------- */
export function excelMenu(kind) {
  openDlg('Excel – ' + TITLE[kind], `
    <p class="muted">استورد ${TITLE[kind]} من ملف Excel (‎.xlsx‎ أو ‎.xls‎ أو ‎.csv‎)، أو صدّر الموجود. السطر الأول في الملف يحتوي أسماء الأعمدة:</p>
    <p class="small cols">${COLS[kind].map(c => `<span class="tag">${c[1]}</span>`).join(' ')}</p>
    ${kind === 'centers' ? '<p class="muted small">الأجهزة: افصل بينها بفاصلة، واكتب العدد بعد ×، مثلاً: Candela Pro ×2، Motus</p>' : ''}
    <p class="muted small">السجل الموجود مسبقاً بنفس ${kind === 'centers' ? 'رقم الهاتف أو الاسم والمحافظة' : 'الاسم'} يُحدَّث بالقيم غير الفارغة ولا يتكرر.</p>
    <div class="row-btns" style="margin-top:14px">
      <label class="btn primary">اختيار ملف للاستيراد<input type="file" id="xlFile" data-kind="${kind}" accept=".xlsx,.xls,.csv" hidden></label>
      <button type="button" class="btn" data-act="xl-template" data-kind="${kind}">تنزيل نموذج فارغ</button>
      <button type="button" class="btn" data-act="xl-export" data-kind="${kind}">تصدير ${TITLE[kind]}</button>
    </div>`);
}

/* ---------- export ---------- */
function rowsFor(kind) {
  if (kind === 'centers') {
    return S.centers.slice().sort((a, b) => a.name.localeCompare(b.name, 'ar')).map(c => ({
      name: c.name, contact: c.contact || '', phone: c.phone || '', gov: c.gov || '', area: c.area || '', address: c.address || '',
      devices: (c.devices || []).map(d => devLabel(c, d)).join('، '), notes: c.notes || ''
    }));
  }
  const d = derive();
  return S.products.slice().sort((a, b) => a.name.localeCompare(b.name, 'ar')).map(p => ({
    name: p.name, category: p.category || '', unit: p.unit || '', cost: num(p.cost), wprice: num(p.wprice), price: num(p.price),
    openQty: num(p.openQty), minQty: num(p.minQty), expiry: p.expiry || '', _stock: d.stock[p.id] || 0
  }));
}
async function writeBook(kind, rows, filename) {
  let X;
  try { X = await loadXLSX(); } catch (e) { toast('تعذّر تحميل مكتبة Excel'); return; }
  const cols = COLS[kind];
  const head = cols.map(c => c[1]);
  if (kind === 'products' && rows.length) head.push('الكمية الحالية (للاطلاع)');
  const aoa = [head, ...rows.map(r => { const a = cols.map(c => r[c[0]] ?? ''); if (kind === 'products') a.push(r._stock); return a; })];
  const ws = X.utils.aoa_to_sheet(aoa);
  ws['!cols'] = head.map((h, i) => ({ wch: Math.min(40, Math.max(h.length + 4, ...aoa.slice(1).map(r => String(r[i] ?? '').length + 2))) }));
  const wb = X.utils.book_new();
  wb.Workbook = { Views: [{ RTL: true }] };
  X.utils.book_append_sheet(wb, ws, TITLE[kind]);
  const out = X.write(wb, { bookType: 'xlsx', type: 'array' });
  const ok = await saveFile(filename, new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  if (ok) toast('حُفظ الملف');
}
export const exportKind = kind => writeBook(kind, rowsFor(kind), `${kind === 'centers' ? 'centers' : 'products'}-${today()}.xlsx`);
export const templateKind = kind => writeBook(kind, [], `${kind}-template.xlsx`);

/* ---------- import ---------- */
function cellDate(v) {
  if (v == null || v === '') return '';
  if (v instanceof Date && !isNaN(v)) return dateStr(new Date(v.getTime() + 12 * 3600e3));
  const s = String(v).trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return '';
}
const str = v => (v instanceof Date ? dateStr(v) : String(v ?? '')).trim();
const digits = p => String(p || '').replace(/\D/g, '').replace(/^963/, '0').replace(/^00963/, '0');
function normGov(g) {
  const n = norm(g); if (!n) return '';
  return GOVS.find(x => norm(x) === n) || GOVS.find(x => n.includes(norm(x)) && x !== 'دمشق') || GOVS.find(x => n.includes(norm(x))) || g.trim();
}
function parseDevices(s) {
  const devices = [], devQty = {};
  String(s || '').split(/[,،;\n]/).map(x => x.trim()).filter(Boolean).forEach(x => {
    const m = x.match(/^(.*?)\s*[×xX*]\s*(\d+)$/);
    const name = (m ? m[1] : x).trim(), q = m ? Math.max(1, +m[2]) : 1;
    if (!name || devices.includes(name)) return;
    devices.push(name);
    if (q > 1) devQty[name] = q;
  });
  return { devices, devQty };
}

/** Reads the sheet and maps its header row onto our fields. */
async function readSheet(kind, file) {
  const X = await loadXLSX();
  const wb = X.read(await file.arrayBuffer(), { cellDates: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const aoa = X.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
  const cols = COLS[kind];
  const match = h => {
    const n = norm(h); if (!n) return null;
    const exact = cols.find(c => [c[0], c[1], ...c[2]].some(a => norm(a) === n));
    if (exact) return exact[0];
    const part = cols.find(c => [c[1], ...c[2]].some(a => norm(a).length > 2 && n.includes(norm(a))));
    return part ? part[0] : null;
  };
  for (let i = 0; i < Math.min(6, aoa.length); i++) {
    const map = aoa[i].map(match);
    if (map.includes('name') && map.filter(Boolean).length >= 2) {
      const used = new Set();
      const fmap = map.map(f => (f && !used.has(f) ? (used.add(f), f) : null));
      return aoa.slice(i + 1).map(r => { const o = {}; fmap.forEach((f, j) => { if (f) o[f] = r[j]; }); return o; });
    }
  }
  // No recognisable header: assume template column order.
  return aoa.slice(1).map(r => { const o = {}; cols.forEach((c, j) => { o[c[0]] = r[j]; }); return o; });
}

function plan(kind, rows) {
  const out = { add: [], upd: [], skip: 0, newLists: {} };
  const addList = (k, v) => { if (v && !L(k).includes(v)) (out.newLists[k] = out.newLists[k] || new Set()).add(v); };
  if (kind === 'centers') {
    const byPhone = new Map(), byName = new Map();
    S.centers.forEach(c => { const p = digits(c.phone); if (p.length >= 7) byPhone.set(p, c); byName.set(norm(c.name) + '|' + c.gov, c); });
    rows.forEach(r => {
      const name = str(r.name);
      if (!name) { out.skip++; return; }
      const gov = normGov(str(r.gov)) || 'دمشق';
      const phone = str(r.phone), p = digits(phone);
      const ex = (p.length >= 7 && byPhone.get(p)) || byName.get(norm(name) + '|' + gov);
      const devCell = str(r.devices);
      const { devices, devQty } = parseDevices(devCell);
      devices.forEach(d => addList('devices', d));
      const val = { name, contact: str(r.contact), phone, gov, area: str(r.area), address: str(r.address), notes: str(r.notes) };
      if (ex) {
        const rec = clone(ex);
        Object.entries(val).forEach(([k, v]) => { if (v) rec[k] = v; });
        if (devCell) { rec.devices = devices; rec.devQty = devQty; }
        out.upd.push(rec);
      } else {
        const rec = { id: rid(), created: Date.now(), ...val, devices, devQty };
        out.add.push(rec);
        if (p.length >= 7) byPhone.set(p, rec);
        byName.set(norm(name) + '|' + gov, rec);
      }
    });
  } else {
    const byName = new Map(S.products.map(p => [norm(p.name), p]));
    rows.forEach(r => {
      const name = str(r.name);
      if (!name) { out.skip++; return; }
      const ex = byName.get(norm(name));
      const val = { name, category: str(r.category), unit: str(r.unit), expiry: cellDate(r.expiry) };
      ['cost', 'wprice', 'price', 'openQty', 'minQty'].forEach(k => { if (str(r[k]) !== '') val[k] = num(r[k]); });
      addList('prodCats', val.category);
      addList('units', val.unit);
      if (ex) {
        const rec = clone(ex);
        Object.entries(val).forEach(([k, v]) => { if (v !== '' && v != null) rec[k] = v; });
        out.upd.push(rec);
      } else {
        const rec = { id: rid(), created: Date.now(), cost: 0, wprice: 0, price: 0, openQty: 0, minQty: 0, ...val, category: val.category || L('prodCats')[0] || '', unit: val.unit || L('units')[0] || '' };
        if (!rec.expiry) delete rec.expiry;
        out.add.push(rec);
        byName.set(norm(name), rec);
      }
    });
  }
  // Same record listed twice in the file: keep the last version only.
  const seen = new Map();
  out.upd.forEach(r => seen.set(r.id, r));
  out.upd = [...seen.values()];
  return out;
}

export async function importFile(kind, file) {
  let rows;
  try { rows = await readSheet(kind, file); }
  catch (e) { toast(window.XLSX ? 'تعذّرت قراءة الملف. تأكد أنه ملف Excel صالح.' : 'تعذّر تحميل مكتبة Excel'); return; }
  const p = plan(kind, rows);
  if (!p.add.length && !p.upd.length) { toast('لم يُعثر على سجلات في الملف. تأكد من أسماء الأعمدة.'); return; }
  const sample = p.add.slice(0, 6).map(r => `<li>${esc(r.name)}${r.gov ? ' – ' + esc(r.gov) : ''}</li>`).join('');
  const newLists = Object.entries(p.newLists).map(([k, s]) => `${{ devices: 'أجهزة', prodCats: 'أصناف', units: 'وحدات' }[k]}: ${esc([...s].join('، '))}`).join('<br>');
  openDlg('مراجعة الاستيراد – ' + TITLE[kind], `
    <div class="stats"><div class="stat"><div class="l">سجلات جديدة</div><div class="v"><span class="num">${p.add.length}</span></div></div>
      <div class="stat"><div class="l">سجلات ستُحدَّث</div><div class="v"><span class="num">${p.upd.length}</span></div></div>
      ${p.skip ? `<div class="stat"><div class="l">أسطر بلا اسم (تُتجاهل)</div><div class="v"><span class="num">${p.skip}</span></div></div>` : ''}</div>
    ${sample ? `<p class="small muted" style="margin-bottom:4px">من الجديد:</p><ul class="small" style="margin-top:0">${sample}${p.add.length > 6 ? '<li>…</li>' : ''}</ul>` : ''}
    ${newLists ? `<p class="small muted">ستُضاف إلى القوائم: <br>${newLists}</p>` : ''}
    <p id="xlProg" class="small muted"></p>`,
  {
    submit: 'استيراد',
    onSave: async () => {
      for (const [k, s] of Object.entries(p.newLists)) await setList(k, [...L(k), ...s]);
      const prog = document.getElementById('xlProg');
      const failed = await putMany(kind, [...p.add, ...p.upd], (n, t) => { if (prog) prog.textContent = `جاري الحفظ… ${n} من ${t}`; });
      closeDlg();
      toast(failed ? `تم الاستيراد مع ${failed} سجل لم يُحفظ، أعد المحاولة` : `تم استيراد ${p.add.length + p.upd.length} سجل`);
      return false;
    }
  });
}

