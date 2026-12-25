/* Transaction forms: sale, purchase, expense, income, receipt (from a customer), payment (to a supplier). */
import { S, UI, L, TYPE_LABEL, $, $$, esc, num, fmtN, money, money2, today, rid, clone, round2, byId, byName, prodName, centerName, engName, intlPhone } from './core.js';
import { derive, purchasePaid, supplierKey, suppliers } from './calc.js';
import { put } from './store.js';
import { openDlg, toast } from './ui.js';
import { opt, partyHTML, partyOk, setParty } from './forms.js';

const TITLES = { sale: 'فاتورة بيع', purchase: 'فاتورة شراء', expense: 'مصروف', income: 'وارد آخر', receipt: 'تحصيل دفعة من عميل', payment: 'سداد لمورّد' };
/** Quantities of the invoice being edited, so its own items count as available stock. */
let editing = {};

const salePrice = (p, ptype) => (ptype === 'w' ? p.wprice : p.price) || p.price || p.wprice || '';

function lineHTML(type, it = {}) {
  const d = derive();
  return `<div class="line"><select class="lp" aria-label="المادة"><option value="">اختر المادة</option>${S.products.slice().sort(byName).map(p => `<option value="${esc(p.id)}" ${p.id === it.pid ? 'selected' : ''}>${esc(p.name)} (${fmtN(d.stock[p.id] || 0)})</option>`).join('')}</select>
  <input class="lq" inputmode="decimal" dir="ltr" placeholder="الكمية" aria-label="الكمية" value="${esc(it.qty ?? '')}"><input class="lr" inputmode="decimal" dir="ltr" placeholder="${type === 'sale' ? 'سعر البيع' : 'التكلفة'}" aria-label="السعر" value="${esc(it.price ?? '')}"><button type="button" class="x" data-act="line-del" aria-label="حذف السطر">×</button></div>`;
}
export const addLine = type => $('#lines').insertAdjacentHTML('beforeend', lineHTML(type));

const blockedDlg = (title, msg, act, label) => openDlg(title, `<div class="empty">${msg}</div>`, { extra: `<button type="button" class="btn primary" data-act="${act}">${label}</button>` });

export function txForm(type, t, preset = {}) {
  const isNew = !t;
  t = t ? clone(t) : { type, date: today(), items: [], centerId: preset.center || '', engId: preset.eng || '', supplier: preset.supplier || '' };
  type = t.type;
  editing = {};
  if (!isNew) (t.items || []).forEach(it => { editing[it.pid] = (editing[it.pid] || 0) + num(it.qty); });

  let body = `<label class="f"><span>التاريخ</span><input type="date" name="date" value="${esc(t.date)}" required></label>`;
  if (type === 'sale' || type === 'purchase') {
    if (!S.products.length) return blockedDlg(TYPE_LABEL[type], 'أضف مواد إلى المخزون أولاً.', 'prod-new', 'إضافة مادة');
    if (type === 'sale') {
      if (!S.centers.length && !S.engineers.length) return blockedDlg('بيع', 'أضف مركزاً أو مهندساً أولاً.', 'center-new', 'إضافة مركز');
      const pt = t.ptype || (isNew ? UI.lastPtype : 'r');
      body += partyHTML(t, 'sale') + `<label class="f"><span>نوع السعر</span><select name="ptype" id="ptype"><option value="w" ${pt === 'w' ? 'selected' : ''}>جملة</option><option value="r" ${pt === 'r' ? 'selected' : ''}>مفرق</option></select></label>`;
    } else {
      body += supplierField(t.supplier);
    }
    body += `<div class="f" style="margin-bottom:6px"><span class="lbl">المواد</span></div>
      <div class="lines"><div id="lines" data-type="${type}">${(t.items && t.items.length ? t.items : [{}]).map(it => lineHTML(type, it)).join('')}</div>
      <button type="button" class="btn sm" data-act="line-add" data-type="${type}">إضافة سطر</button></div>`;
    const paidVal = type === 'purchase' && !isNew ? purchasePaid(t) : t.paid;
    body += `<div class="grid2">${type === 'sale' ? `<label class="f"><span>حسم</span><input name="discount" id="disc" inputmode="decimal" dir="ltr" value="${esc(t.discount || '')}"></label>` : ''}
      <label class="f"><span>${type === 'sale' ? 'المدفوع الآن' : 'المدفوع للمورّد'}</span><input name="paid" id="paid" inputmode="decimal" dir="ltr" value="${esc(paidVal ?? '')}" ${isNew ? '' : 'data-touched="1"'}></label></div>`;
    body += `<div class="totals"><span>الإجمالي</span><span id="tot">${money(t.total || 0)}</span></div><div id="due" class="small muted"></div>`;
  } else {
    if (type === 'expense') body += `<label class="f"><span>البند</span><select name="category">${opt(L('expCats'), t.category)}</select></label>`;
    if (type === 'income') body += `<label class="f"><span>المصدر / الوصف *</span><input name="desc" value="${esc(t.desc)}" placeholder="مثلاً: عمولة، صيانة جهاز"></label>`;
    if (type === 'receipt') {
      const d = derive(), k = t.engId || t.centerId;
      body += partyHTML(t, 'receipt') + `<p class="small muted" id="rcDebt">${k ? 'الدين الحالي: ' + money(d.debt[k] || 0) : ''}</p>`;
    }
    if (type === 'payment') {
      body += supplierField(t.supplier, true) + `<p class="small muted" id="supDebt">${supDebtText(t.supplier)}</p>`;
    }
    body += `<label class="f"><span>المبلغ *</span><input name="total" inputmode="decimal" dir="ltr" value="${esc(t.total ?? '')}"></label>`;
  }
  body += `<label class="f"><span>ملاحظة</span><input name="note" value="${esc(t.note)}"></label>`;

  let extra = '';
  if (!isNew) {
    if (type === 'sale') {
      extra += `<button type="button" class="btn" data-act="inv-copy" data-id="${esc(t.id)}">نسخ الفاتورة</button>`;
      const ph = intlPhone(byId('engineers', t.engId)?.phone || byId('centers', t.centerId)?.phone);
      if (ph) extra += `<a class="btn" href="https://wa.me/${esc(ph)}?text=${encodeURIComponent(invoiceText(t))}" target="_blank" rel="noopener">إرسال واتساب</a>`;
    }
    extra += `<button type="button" class="btn danger" data-act="tx-del" data-id="${esc(t.id)}">حذف الحركة</button>`;
  }
  openDlg((isNew ? '' : 'تعديل ') + TITLES[type], body, { onSave: fd => saveTx(type, t, fd, isNew), extra });
  if (type === 'sale' || type === 'purchase') recalc();
}

function supplierField(val, required) {
  return `<label class="f"><span>المورّد${required ? ' *' : ''}</span><input name="supplier" id="supplier" list="supList" value="${esc(val)}" placeholder="اسم المورّد أو الشركة" autocomplete="off"></label>
    <datalist id="supList">${suppliers().map(s => `<option value="${esc(s)}"></option>`).join('')}</datalist>`;
}
function supDebtText(s) {
  if (!String(s || '').trim()) return '';
  const v = derive().supDebt[supplierKey(s)] || 0;
  return 'المستحق لهذا المورّد: ' + money(v);
}

function readLines() {
  return $$('#lines .line').map(l => ({ pid: l.querySelector('.lp').value, qty: num(l.querySelector('.lq').value), price: num(l.querySelector('.lr').value) })).filter(it => it.pid && it.qty > 0);
}

/** Recomputes the invoice total, the unpaid remainder and stock warnings. Returns the total. */
export function recalc() {
  const box = $('#lines'); if (!box) return 0;
  const type = box.dataset.type;
  const items = readLines();
  const sub = items.reduce((s, it) => s + it.qty * it.price, 0);
  const disc = $('#disc');
  const total = round2(Math.max(0, sub - (disc ? num(disc.value) : 0)));
  const t2 = money2(total);
  $('#tot').innerHTML = money(total) + (t2 ? ` <span class="small muted">≈ ${t2}</span>` : '');
  const paid = $('#paid');
  if (paid) {
    if (!paid.dataset.touched) paid.value = total || '';
    const due = total - num(paid.value);
    $('#due').innerHTML = due > 0.0001 ? (type === 'sale' ? 'يبقى ديناً على العميل: ' : 'يبقى ديناً للمورّد: ') + `<b class="neg">${money(due)}</b>` : '';
  }
  $$('#lines .line-hint').forEach(h => h.remove());
  if (type === 'sale') {
    const d = derive(), need = {};
    $$('#lines .line').forEach(l => {
      const pid = l.querySelector('.lp').value; if (!pid) return;
      need[pid] = (need[pid] || 0) + num(l.querySelector('.lq').value);
      const avail = (d.stock[pid] || 0) + (editing[pid] || 0);
      if (need[pid] > avail) l.insertAdjacentHTML('afterend', `<div class="line-hint">الكمية أكبر من المتوفر (${fmtN(avail)})</div>`);
    });
  }
  return total;
}

/** Fills the price when a product is chosen, and refreshes prices when the price type changes. */
export function onLineProduct(sel) {
  const p = byId('products', sel.value);
  const r = sel.closest('.line').querySelector('.lr');
  const type = $('#lines').dataset.type;
  if (p) r.value = type === 'sale' ? salePrice(p, $('#ptype')?.value) : (p.cost || '');
  recalc();
}
export function onPriceType() {
  const pt = $('#ptype').value;
  $$('#lines .line').forEach(l => { const p = byId('products', l.querySelector('.lp').value); if (p) l.querySelector('.lr').value = salePrice(p, pt); });
  recalc();
}
export function updDebt() {
  const rc = $('#rcDebt');
  if (rc) {
    const b = document.querySelector('input[name=buyer]:checked')?.value;
    const s = b === 'eng' ? $('#pEng') : $('#pCenter');
    const id = s ? s.value : '';
    rc.innerHTML = id ? 'الدين الحالي: ' + money(derive().debt[id] || 0) : '';
  }
  const sd = $('#supDebt');
  if (sd) sd.innerHTML = supDebtText($('#supplier')?.value);
}

function saveTx(type, t, fd, isNew) {
  const rec = { ...t, id: t.id || rid(), created: t.created || Date.now(), type, date: fd.date || today(), note: (fd.note || '').trim() };
  if (type === 'sale' || type === 'purchase') {
    const items = readLines();
    if (!items.length) { toast('أضف مادة واحدة على الأقل مع الكمية'); return false; }
    if (type === 'sale' && !partyOk(fd)) return false;
    const total = recalc();
    if (num(fd.paid) < 0) { toast('المبلغ المدفوع غير صحيح'); return false; }
    rec.paid = round2(Math.min(num(fd.paid), total));
    if (type === 'sale') {
      setParty(rec, fd, true);
      rec.ptype = fd.ptype || 'w';
      UI.lastPtype = rec.ptype;
      rec.discount = num(fd.discount);
      const old = {};
      (t.items || []).forEach(it => { old[it.pid] = it.cost; });
      // Cost is frozen at the time of sale, so later purchases don't change past profit.
      rec.items = items.map(it => ({ ...it, cost: old[it.pid] ?? num(byId('products', it.pid)?.cost) }));
    } else {
      rec.supplier = (fd.supplier || '').trim();
      rec.items = items;
      if (isNew) {
        // Weighted-average cost update.
        const d = derive();
        items.forEach(it => {
          const p = byId('products', it.pid); if (!p) return;
          const cur = Math.max(0, d.stock[p.id] || 0);
          const newCost = (cur * num(p.cost) + it.qty * it.price) / ((cur + it.qty) || 1);
          put('products', { ...clone(p), cost: round2(newCost) });
        });
      }
    }
    rec.total = total;
  } else {
    if (num(fd.total) <= 0) { toast('اكتب مبلغاً صحيحاً'); return false; }
    if (type === 'receipt' && !partyOk(fd)) return false;
    if (type === 'income' && !(fd.desc || '').trim()) { toast('اكتب وصف الوارد'); return false; }
    if (type === 'payment' && !(fd.supplier || '').trim()) { toast('اكتب اسم المورّد'); return false; }
    rec.total = round2(num(fd.total));
    if (type === 'expense') rec.category = fd.category;
    if (type === 'income') rec.desc = fd.desc.trim();
    if (type === 'receipt') setParty(rec, fd, false);
    if (type === 'payment') rec.supplier = fd.supplier.trim();
  }
  put('txns', rec);
  toast(isNew ? 'سُجّلت الحركة' : 'حُفظت التعديلات');
}

/** Plain-text invoice for WhatsApp or copying. */
export function invoiceText(t) {
  const cur = S.settings.cur || '';
  const lines = [
    `فاتورة بيع${S.settings.biz ? ' – ' + S.settings.biz : ''}`,
    `التاريخ: ${t.date}`,
    `العميل: ${t.engId ? engName(t.engId) + (t.forCenterId ? ' (لصالح ' + centerName(t.forCenterId) + ')' : '') : centerName(t.centerId)}`,
    '',
    ...(t.items || []).map(it => `• ${prodName(it.pid)}: ${fmtN(it.qty)} × ${fmtN(it.price)} = ${fmtN(it.qty * it.price)} ${cur}`),
    ''
  ];
  if (num(t.discount)) lines.push(`الحسم: ${fmtN(t.discount)} ${cur}`);
  lines.push(`الإجمالي: ${fmtN(t.total)} ${cur}`, `المدفوع: ${fmtN(t.paid)} ${cur}`);
  const due = num(t.total) - num(t.paid);
  if (due > 0.0001) lines.push(`المتبقي: ${fmtN(due)} ${cur}`);
  if (t.note) lines.push('', 'ملاحظة: ' + t.note);
  return lines.join('\n');
}

