/*
 * Transaction forms: sale, purchase, expense, income, receipt (from a customer), payment (to a supplier),
 * refund (money paid back to a customer), exchange (between the two currency boxes), dist (profit paid to partners).
 * Every form except exchange has a currency: the main one or the second one with that day's rate.
 */
import {
  S, UI, L, TYPE_LABEL, $, $$, esc, num, fmtN, money, today, rid, clone, round2, byId, byName, prodName, intlPhone,
  mainCur, secondCur, curOf, fx
} from './core.js';
import { derive, purchasePaid, supplierKey, suppliers, partyName } from './calc.js';
import { put, saveSettings } from './store.js';
import { openDlg, toast } from './ui.js';
import { opt, partyHTML, partyOk, setParty, curField, curOpts, readCur } from './forms.js';

const TITLES = {
  sale: 'فاتورة بيع', purchase: 'فاتورة شراء', expense: 'مصروف', income: 'وارد آخر', receipt: 'تحصيل دفعة من عميل', payment: 'سداد لمورّد',
  refund: 'مرتجع مبيعات (مبلغ أُعيد لعميل)', exchange: 'تصريف عملة بين الصندوقين', dist: 'توزيع أرباح على الشركاء'
};
/** Quantities of the invoice being edited, so its own items count as available stock. */
let editing = {};

const salePrice = (p, ptype) => num((ptype === 'w' ? p.wprice : p.price) || p.price || p.wprice);
/** Currency chosen in the open form. */
const formCur = () => $('#txCur')?.value || mainCur();
const formRate = () => num($('#txRate')?.value);
/** Product prices and costs are kept in the main currency: show them in the form's currency. */
const toFormCur = v => {
  if (!v) return '';
  if (formCur() === mainCur()) return v;
  const k = formRate();
  return k > 0 ? Math.round(v * k) : '';
};

function lineHTML(type, it = {}) {
  const d = derive();
  return `<div class="line"><select class="lp" aria-label="المادة"><option value="">اختر المادة</option>${S.products.slice().sort(byName).map(p => `<option value="${esc(p.id)}" ${p.id === it.pid ? 'selected' : ''}>${esc(p.name)} (${fmtN(d.stock[p.id] || 0)})</option>`).join('')}</select>
  <input class="lq" inputmode="decimal" dir="ltr" placeholder="الكمية" aria-label="الكمية" value="${esc(it.qty ?? '')}"><input class="lr" inputmode="decimal" dir="ltr" placeholder="${type === 'sale' ? 'سعر البيع' : 'التكلفة'}" aria-label="السعر" value="${esc(it.price ?? '')}"><button type="button" class="x" data-act="line-del" aria-label="حذف السطر">×</button></div>`;
}
export const addLine = type => $('#lines').insertAdjacentHTML('beforeend', lineHTML(type));


export function txForm(type, t, preset = {}) {
  const isNew = !t;
  t = t ? clone(t) : { type, date: today(), items: [], centerId: preset.center || '', engId: preset.eng || '', supplier: preset.supplier || '', cur: UI.lastCur || mainCur() };
  if (isNew && t.cur !== mainCur() && t.cur !== secondCur()) t.cur = mainCur();
  type = t.type;
  editing = {};
  if (!isNew) (t.items || []).forEach(it => { editing[it.pid] = (editing[it.pid] || 0) + num(it.qty); });

  let body = `<label class="f"><span>التاريخ</span><input type="date" name="date" value="${esc(t.date)}" required></label>`;
  if (type === 'exchange') body += exchangeFields(t);
  else body += curField(t);

  if (type === 'sale' || type === 'purchase') {
    if (type === 'sale') {
      const pt = t.ptype || (isNew ? UI.lastPtype : 'r');
      body += partyHTML(t, 'sale') + `<label class="f"><span>نوع السعر</span><select name="ptype" id="ptype"><option value="w" ${pt === 'w' ? 'selected' : ''}>جملة</option><option value="r" ${pt === 'r' ? 'selected' : ''}>مفرق</option></select></label>`;
    } else {
      body += supplierField(t.supplier);
    }
    // Amount only: for sales and purchases recorded without item lines (as in the cash journal).
    const amountOnly = isNew ? !S.products.length : !(t.items || []).length;
    body += `<label class="check"><input type="checkbox" name="noItems" id="noItems" ${amountOnly ? 'checked' : ''}> المبلغ فقط، بدون تفاصيل المواد${type === 'purchase' ? ' <span class="muted small">(يُحسب تكلفةً في شهره، ولا يدخل المخزون)</span>' : ''}</label>
      <div id="itemsBox" ${amountOnly ? 'hidden' : ''}><div class="f" style="margin-bottom:6px"><span class="lbl">المواد</span></div>
      <div class="lines"><div id="lines" data-type="${type}">${(t.items && t.items.length ? t.items : [{}]).map(it => lineHTML(type, it)).join('')}</div>
      <button type="button" class="btn sm" data-act="line-add" data-type="${type}">إضافة سطر</button></div></div>
      <div id="amountBox" ${amountOnly ? '' : 'hidden'}><label class="f"><span>المبلغ *</span><input name="amount" id="amount" inputmode="decimal" dir="ltr" value="${esc(amountOnly && !isNew ? round2(num(t.total) + num(t.discount)) : '')}"></label></div>`;
    const paidVal = type === 'purchase' && !isNew ? purchasePaid(t) : t.paid;
    body += `<div class="grid2">${type === 'sale' ? `<label class="f"><span>حسم</span><input name="discount" id="disc" inputmode="decimal" dir="ltr" value="${esc(t.discount || '')}"></label>` : ''}
      <label class="f"><span>${type === 'sale' ? 'المدفوع الآن' : 'المدفوع للمورّد'}</span><input name="paid" id="paid" inputmode="decimal" dir="ltr" value="${esc(paidVal ?? '')}" ${isNew ? '' : 'data-touched="1"'}></label></div>`;
    body += `<div class="totals"><span>الإجمالي</span><span id="tot">${money(t.total || 0, curOf(t))}</span></div><div id="due" class="small muted"></div>`;
  } else if (type !== 'exchange') {
    if (type === 'expense') body += `<label class="f"><span>البند</span><select name="category">${opt(L('expCats'), t.category)}</select></label>`;
    if (type === 'income') body += `<label class="f"><span>المصدر / الوصف *</span><input name="desc" value="${esc(t.desc)}" placeholder="مثلاً: عمولة، صيانة جهاز"></label>`;
    if (type === 'receipt' || type === 'refund') {
      const d = derive(), k = t.engId || t.centerId;
      body += partyHTML(t, type) + (type === 'receipt' ? `<p class="small muted" id="rcDebt">${k ? 'الدين الحالي: ' + money(d.debt[k] || 0) : ''}</p>` : '');
    }
    if (type === 'payment') {
      body += supplierField(t.supplier, true) + `<p class="small muted" id="supDebt">${supDebtText(t.supplier)}</p>`;
    }
    if (type === 'dist') {
      body += `<label class="f"><span>الشريك</span><select name="partnerId"><option value="">كل الشركاء بالتساوي</option>${S.partners.slice().sort(byName).map(p => `<option value="${esc(p.id)}" ${p.id === t.partnerId ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
        <p class="small muted">التوزيع يُخرج المبلغ من الصندوق، ولا يُحسب مصروفاً ولا يُنقص رأس مال الشريك.</p>`;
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
  if (type === 'exchange') exRate();
}

function exchangeFields(t) {
  const m = mainCur(), c2 = secondCur() || m;
  const from = t.cur || c2, to = t.toCur || (from === m ? c2 : m);
  return `<div class="grid2"><label class="f"><span>دفعنا من صندوق</span><select name="cur" id="exFrom">${curOpts(from)}</select></label>
      <label class="f"><span>المبلغ المدفوع *</span><input name="total" id="exAmt" inputmode="decimal" dir="ltr" value="${esc(t.total ?? '')}"></label></div>
    <div class="grid2"><label class="f"><span>واستلمنا في صندوق</span><select name="toCur" id="exTo">${curOpts(to)}</select></label>
      <label class="f"><span>المبلغ المستلم *</span><input name="toTotal" id="exGot" inputmode="decimal" dir="ltr" value="${esc(t.toTotal ?? '')}"></label></div>
    <p class="small muted" id="exRate"></p>`;
}
/** Units of the second currency per 1 main, from an exchange's two amounts. */
function impliedRate(fromCur, paid, got) {
  if (!(paid > 0) || !(got > 0)) return 0;
  return fromCur === mainCur() ? got / paid : paid / got;
}
export function exRate() {
  const el = $('#exRate'); if (!el) return;
  const from = $('#exFrom').value, to = $('#exTo').value;
  if (from === to) { el.textContent = 'اختر صندوقين مختلفين.'; return; }
  const k = impliedRate(from, num($('#exAmt').value), num($('#exGot').value));
  el.innerHTML = k ? `سعر الصرف في هذه العملية: 1 ${esc(mainCur())} = <span class="num">${fmtN(round2(k))}</span> ${esc(secondCur())}` : '';
}

function supplierField(val, required) {
  return `<label class="f"><span>المورّد${required ? ' *' : ''}</span><input name="supplier" id="supplier" list="supList" value="${esc(val)}" placeholder="اسم المورّد أو الشركة" autocomplete="off"></label>
    <datalist id="supList">${suppliers().map(s => `<option value="${esc(s)}"></option>`).join('')}</datalist>`;
}
function supDebtText(s) {
  if (!String(s || '').trim()) return '';
  const v = derive().supDebt[supplierKey(s)] || 0;
  return v < -0.0001 ? 'مدفوع مقدّماً لهذا المورّد: ' + money(-v) : 'المستحق لهذا المورّد: ' + money(v);
}

const amountOnly = () => !!$('#noItems')?.checked;
function readLines() {
  if (amountOnly()) return [];
  return $$('#lines .line').map(l => ({ pid: l.querySelector('.lp').value, qty: num(l.querySelector('.lq').value), price: num(l.querySelector('.lr').value) })).filter(it => it.pid && it.qty > 0);
}

/** Recomputes the invoice total, the unpaid remainder and stock warnings. Returns the total. */
export function recalc() {
  const box = $('#lines'); if (!box) return 0;
  const type = box.dataset.type, cur = formCur();
  const sub = amountOnly() ? num($('#amount')?.value) : readLines().reduce((s, it) => s + it.qty * it.price, 0);
  const disc = $('#disc');
  const total = round2(Math.max(0, sub - (disc ? num(disc.value) : 0)));
  let other = '';
  if (cur !== mainCur() && formRate() > 0) other = money(round2(total / formRate()));
  else if (cur === mainCur() && secondCur() && num(S.settings.rate) > 0) other = money(Math.round(total * num(S.settings.rate)), secondCur());
  $('#tot').innerHTML = money(total, cur) + (other ? ` <span class="small muted">≈ ${other}</span>` : '');
  const paid = $('#paid');
  if (paid) {
    if (!paid.dataset.touched) paid.value = total || '';
    const due = total - num(paid.value);
    $('#due').innerHTML = due > 0.0001 ? (type === 'sale' ? 'يبقى ديناً على العميل: ' : 'يبقى ديناً للمورّد: ') + `<b class="neg">${money(due, cur)}</b>` : '';
  }
  $$('#lines .line-hint').forEach(h => h.remove());
  if (type === 'sale' && !amountOnly()) {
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

/** Fills the price when a product is chosen, and refreshes prices when the price type or currency changes. */
export function onLineProduct(sel) {
  const p = byId('products', sel.value);
  const r = sel.closest('.line').querySelector('.lr');
  const type = $('#lines').dataset.type;
  if (p) r.value = toFormCur(type === 'sale' ? salePrice(p, $('#ptype')?.value) : num(p.cost));
  recalc();
}
export function onPriceType() {
  const box = $('#lines');
  if (box) {
    const type = box.dataset.type, pt = $('#ptype')?.value;
    $$('#lines .line').forEach(l => { const p = byId('products', l.querySelector('.lp').value); if (p) l.querySelector('.lr').value = toFormCur(type === 'sale' ? salePrice(p, pt) : num(p.cost)); });
  }
  recalc();
}
/** Currency changed: show or hide the rate, and re-price the item lines. */
export function onCurChange() {
  const rb = $('#rateBox');
  if (rb) rb.hidden = formCur() === mainCur();
  onPriceType();
}
export function onAmountMode() {
  const on = amountOnly();
  $('#itemsBox').hidden = on;
  $('#amountBox').hidden = !on;
  recalc();
}
export function updDebt() {
  const rc = $('#rcDebt');
  if (rc) {
    const b = document.querySelector('input[name=buyer]:checked')?.value;
    const s = b === 'eng' ? $('#pEng') : b === 'center' ? $('#pCenter') : null;
    const id = s ? s.value : '';
    rc.innerHTML = id ? 'الدين الحالي: ' + money(derive().debt[id] || 0) : '';
  }
  const sd = $('#supDebt');
  if (sd) sd.innerHTML = supDebtText($('#supplier')?.value);
}

function saveTx(type, t, fd, isNew) {
  const rec = { ...t, id: t.id || rid(), created: t.created || Date.now(), type, date: fd.date || today(), note: (fd.note || '').trim() };

  if (type === 'exchange') {
    const paid = num(fd.total), got = num(fd.toTotal);
    if (fd.cur === fd.toCur) { toast('اختر صندوقين مختلفين'); return false; }
    if (!(paid > 0) || !(got > 0)) { toast('اكتب المبلغين المدفوع والمستلم'); return false; }
    Object.assign(rec, { cur: fd.cur, total: round2(paid), toCur: fd.toCur, toTotal: round2(got) });
    delete rec.rate;
    put('txns', rec);
    // The newest exchange sets the current rate used to pre-fill forms and show totals.
    const k = impliedRate(fd.cur, paid, got);
    const newest = !S.txns.some(x => x.type === 'exchange' && x.id !== rec.id && (x.date || '') > rec.date);
    if (k > 0 && newest && secondCur()) { S.settings = { ...S.settings, rate: round2(k) }; saveSettings(); }
    toast(isNew ? 'سُجّل التصريف' : 'حُفظت التعديلات');
    return;
  }

  if (!readCur(rec, fd)) return false;

  if (type === 'sale' || type === 'purchase') {
    const items = readLines();
    const noItems = amountOnly();
    if (!noItems && !items.length) { toast('أضف مادة واحدة على الأقل مع الكمية، أو اختر «المبلغ فقط»'); return false; }
    if (type === 'sale' && !partyOk(fd)) return false;
    const total = recalc();
    if (!(total > 0)) { toast('اكتب المبلغ'); return false; }
    if (num(fd.paid) < 0) { toast('المبلغ المدفوع غير صحيح'); return false; }
    rec.paid = round2(Math.min(num(fd.paid), total));
    if (type === 'sale') {
      setParty(rec, fd, true);
      rec.ptype = fd.ptype || 'w';
      UI.lastPtype = rec.ptype;
      rec.discount = num(fd.discount);
      const old = {};
      (t.items || []).forEach(it => { old[it.pid] = it.cost; });
      // Cost (main currency) is frozen at the time of sale, so later purchases don't change past profit.
      rec.items = items.map(it => ({ ...it, cost: old[it.pid] ?? num(byId('products', it.pid)?.cost) }));
    } else {
      rec.supplier = (fd.supplier || '').trim();
      rec.items = items;
      if (isNew && items.length) {
        // Weighted-average cost update, in the main currency.
        const d = derive(), f = fx(rec);
        items.forEach(it => {
          const p = byId('products', it.pid); if (!p) return;
          const cur = Math.max(0, d.stock[p.id] || 0);
          const newCost = (cur * num(p.cost) + it.qty * it.price * f) / ((cur + it.qty) || 1);
          put('products', { ...clone(p), cost: round2(newCost) });
        });
      }
    }
    rec.total = total;
  } else {
    if (num(fd.total) <= 0) { toast('اكتب مبلغاً صحيحاً'); return false; }
    if ((type === 'receipt' || type === 'refund') && !partyOk(fd)) return false;
    if (type === 'income' && !(fd.desc || '').trim()) { toast('اكتب وصف الوارد'); return false; }
    if (type === 'payment' && !(fd.supplier || '').trim()) { toast('اكتب اسم المورّد'); return false; }
    rec.total = round2(num(fd.total));
    if (type === 'expense') rec.category = fd.category;
    if (type === 'income') rec.desc = fd.desc.trim();
    if (type === 'receipt' || type === 'refund') setParty(rec, fd, false);
    if (type === 'payment') rec.supplier = fd.supplier.trim();
    if (type === 'dist') rec.partnerId = fd.partnerId || '';
  }
  UI.lastCur = rec.cur;
  put('txns', rec);
  toast(isNew ? 'سُجّلت الحركة' : 'حُفظت التعديلات');
}

/** Plain-text invoice for WhatsApp or copying. */
export function invoiceText(t) {
  const cur = curOf(t);
  const lines = [
    `فاتورة بيع${S.settings.biz ? ' – ' + S.settings.biz : ''}`,
    `التاريخ: ${t.date}`,
    `العميل: ${partyName(t)}`,
    ''
  ];
  if ((t.items || []).length) lines.push(...t.items.map(it => `• ${prodName(it.pid)}: ${fmtN(it.qty)} × ${fmtN(it.price)} = ${fmtN(it.qty * it.price)} ${cur}`), '');
  if (num(t.discount)) lines.push(`الحسم: ${fmtN(t.discount)} ${cur}`);
  lines.push(`الإجمالي: ${fmtN(t.total)} ${cur}`, `المدفوع: ${fmtN(t.paid)} ${cur}`);
  const due = num(t.total) - num(t.paid);
  if (due > 0.0001) lines.push(`المتبقي: ${fmtN(due)} ${cur}`);
  if (t.note) lines.push('', 'ملاحظة: ' + t.note);
  return lines.join('\n');
}
