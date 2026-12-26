/* Forms and detail views for centers, engineers, products, partners and capital. */
import { S, UI, GOVS, L, esc, num, fmtN, money, money2, today, rid, clone, byId, byName, centerName, dq, devLabel, intlPhone, mainCur, secondCur, curOf, fx } from './core.js';
import { derive, partnerTotals, sortTx, buyerNames } from './calc.js';
import { put, setList } from './store.js';
import { openDlg, openView, toast } from './ui.js';
import { txRows } from './views.js';

/* ---------- currency (cash box) ---------- */
export const curOpts = sel => [mainCur(), secondCur()].filter(Boolean).map(c => `<option ${c === sel ? 'selected' : ''}>${esc(c)}</option>`).join('');
/** Currency (cash box) select and, for the second currency, the exchange rate of that day. */
export function curField(r) {
  const c2 = secondCur();
  if (!c2) return '';
  const c = curOf(r);
  return `<div class="grid2"><label class="f"><span>الصندوق / العملة</span><select name="cur" id="txCur">${curOpts(c)}</select></label>
    <div id="rateBox" ${c === mainCur() ? 'hidden' : ''}><label class="f"><span>سعر الصرف (1 ${esc(mainCur())} = ؟ ${esc(c2)})</span><input name="rate" id="txRate" inputmode="decimal" dir="ltr" value="${esc(r.rate || S.settings.rate || '')}"></label></div></div>`;
}
/** Copies the form's currency and rate onto a record. Returns false (with a message) when the rate is missing. */
export function readCur(rec, fd) {
  rec.cur = fd.cur || mainCur();
  if (rec.cur !== mainCur()) {
    const k = num(fd.rate);
    if (!(k > 0)) { toast('اكتب سعر الصرف'); return false; }
    rec.rate = k;
  } else delete rec.rate;
  return true;
}
/** Total of a list of records' amounts, in the main currency. */
const sumMain = list => list.reduce((s, t) => s + num(t.total) * fx(t), 0);

/** <option>s for a list, keeping a stored value that is no longer in the list. */
export const opt = (list, sel) => (sel && !list.includes(sel) ? [...list, sel] : list).map(v => `<option ${v === sel ? 'selected' : ''}>${esc(v)}</option>`).join('');
const delBtn = (act, id, label) => `<button type="button" class="btn danger" data-act="${act}" data-id="${esc(id)}">${label}</button>`;

function contactLinks(phone) {
  const intl = intlPhone(phone);
  if (!intl) return '—';
  return `<span class="num">${esc(phone)}</span> <span class="row-btns inline no-print"><a class="btn sm" href="tel:+${esc(intl)}">اتصال</a><a class="btn sm" href="https://wa.me/${esc(intl)}" target="_blank" rel="noopener">واتساب</a></span>`;
}
function partyStats(total, debt, totalLabel) {
  const d2 = money2(debt);
  return `<div class="stats"><div class="stat"><div class="l">${totalLabel}</div><div class="v">${money(total)}</div></div>
    <div class="stat"><div class="l">الدين المتبقي</div><div class="v ${debt > 0.0001 ? 'neg' : ''}">${money(debt)}</div>${d2 && debt > 0.0001 ? `<div class="small muted">≈ ${d2}</div>` : ''}</div></div>`;
}

/* ---------- centers ---------- */
export function centerForm(c) {
  const isNew = !c;
  c = c || { gov: 'دمشق', devices: [] };
  const known = L('devices');
  const custom = (c.devices || []).filter(x => !known.includes(x)).join('، ');
  openDlg(isNew ? 'مركز جديد' : 'تعديل المركز', `
    <label class="f"><span>اسم المركز *</span><input name="name" required value="${esc(c.name)}" autocomplete="off"></label>
    <div class="grid2"><label class="f"><span>اسم المسؤول / الطبيب</span><input name="contact" value="${esc(c.contact)}"></label>
    <label class="f"><span>رقم التواصل</span><input name="phone" type="tel" dir="ltr" inputmode="tel" value="${esc(c.phone)}" placeholder="09xx xxx xxx"></label></div>
    <div class="grid2"><label class="f"><span>المحافظة</span><select name="gov">${opt(GOVS, c.gov)}</select></label>
    <label class="f"><span>المنطقة / الحي</span><input name="area" value="${esc(c.area)}" placeholder="مثلاً: المزة"></label></div>
    <label class="f"><span>العنوان التفصيلي</span><textarea name="address" placeholder="الشارع، البناء، الطابق، أقرب معلم">${esc(c.address)}</textarea></label>
    <div class="f" style="margin-bottom:6px"><span class="lbl">الأجهزة الموجودة لديه</span></div>
    <div class="chips">${known.length ? '' : '<span class="muted small">قائمة الأجهزة فارغة، أضفها من الإعدادات.</span>'}${known.map(dv => `<span class="chip dq"><label><input type="checkbox" name="dev_${esc(dv)}" ${(c.devices || []).includes(dv) ? 'checked' : ''}><span>${esc(dv)}</span></label><input class="q" type="number" min="1" step="1" inputmode="numeric" dir="ltr" name="qty_${esc(dv)}" value="${dq(c, dv)}" aria-label="عدد ${esc(dv)}"></span>`).join('')}</div>
    <p class="muted small" style="margin:-6px 0 12px">اختر الجهاز ثم اكتب عدده في الخانة التي تظهر بجانبه.</p>
    <label class="f"><span>أجهزة غير موجودة في القائمة (افصل بفاصلة، وستُضاف إلى القائمة)</span><input name="devOther" value="${esc(custom)}"></label>
    <label class="f"><span>ملاحظات</span><textarea name="notes">${esc(c.notes)}</textarea></label>`,
  {
    onSave: fd => {
      const name = (fd.name || '').trim();
      if (!name) { toast('اكتب اسم المركز'); return false; }
      const dup = S.centers.find(x => x.id !== c.id && x.name.trim() === name && x.gov === fd.gov);
      if (dup && isNew) { toast('يوجد مركز بنفس الاسم في ' + fd.gov); return false; }
      const devices = known.filter(dv => fd['dev_' + dv]);
      const devQty = {};
      devices.forEach(dv => { const q = Math.max(1, Math.round(num(fd['qty_' + dv]) || 1)); if (q > 1) devQty[dv] = q; });
      (fd.devOther || '').split(/[,،]/).map(s => s.trim()).filter(Boolean).forEach(x => { if (!devices.includes(x)) devices.push(x); });
      const fresh = devices.filter(x => !known.includes(x));
      if (fresh.length) setList('devices', [...known, ...fresh]);
      fresh.forEach(x => { if (dq(c, x) > 1) devQty[x] = dq(c, x); });
      put('centers', { id: c.id || rid(), created: c.created || Date.now(), name, contact: (fd.contact || '').trim(), phone: (fd.phone || '').trim(), gov: fd.gov, area: (fd.area || '').trim(), address: (fd.address || '').trim(), devices, devQty, notes: (fd.notes || '').trim() });
      toast(isNew ? 'أُضيف المركز' : 'حُفظت التعديلات');
    },
    extra: isNew ? '' : delBtn('center-del', c.id, 'حذف المركز')
  });
}

export function centerView(id) {
  const c = byId('centers', id); if (!c) return;
  const debt = derive().debt[id] || 0;
  const tx = sortTx(S.txns.filter(t => t.centerId === id || t.forCenterId === id));
  const total = sumMain(tx.filter(t => t.type === 'sale')) - sumMain(tx.filter(t => t.type === 'refund'));
  openView(`<div class="dlg-head"><h2>${esc(c.name)}</h2><button type="button" class="close" data-act="close" aria-label="إغلاق">×</button></div>
  <dl class="kv"><dt>المسؤول</dt><dd>${esc(c.contact || '—')}</dd><dt>الهاتف</dt><dd>${contactLinks(c.phone)}</dd>
    <dt>المحافظة</dt><dd>${esc(c.gov || '')}${c.area ? ' – ' + esc(c.area) : ''}</dd><dt>العنوان</dt><dd>${esc(c.address || '—')}</dd>
    <dt>الأجهزة</dt><dd>${(c.devices || []).map(x => `<span class="tag" style="margin:2px">${esc(devLabel(c, x))}</span>`).join('') || '—'}</dd>${c.notes ? `<dt>ملاحظات</dt><dd>${esc(c.notes)}</dd>` : ''}</dl>
  ${partyStats(total, debt, 'إجمالي المشتريات منك')}
  <div class="list" style="margin-bottom:12px">${txRows(tx.slice(0, 15), 'لا توجد تعاملات مع هذا المركز بعد.')}</div>
  <div class="dlg-foot"><button class="btn primary" data-act="new-tx" data-type="sale" data-center="${esc(id)}">بيع لهذا المركز</button>${debt > 0.0001 ? `<button class="btn" data-act="new-tx" data-type="receipt" data-center="${esc(id)}">تحصيل دفعة</button>` : ''}<button class="btn" data-act="center-edit" data-id="${esc(id)}">تعديل البيانات</button></div>`);
}

/* ---------- engineers ---------- */
export function engForm(e) {
  const isNew = !e;
  e = e || { gov: 'دمشق' };
  openDlg(isNew ? 'مهندس جديد' : 'تعديل بيانات المهندس', `
    <label class="f"><span>الاسم *</span><input name="name" value="${esc(e.name)}" autocomplete="off"></label>
    <label class="f"><span>رقم الهاتف</span><input name="phone" type="tel" dir="ltr" inputmode="tel" value="${esc(e.phone)}" placeholder="09xx xxx xxx"></label>
    <div class="grid2"><label class="f"><span>المحافظة</span><select name="gov">${opt(GOVS, e.gov)}</select></label>
    <label class="f"><span>المنطقة</span><input name="area" value="${esc(e.area)}"></label></div>
    <label class="f"><span>ملاحظات</span><textarea name="notes" placeholder="مثلاً: الأجهزة التي يخدمها، شروط الدفع">${esc(e.notes)}</textarea></label>`,
  {
    onSave: fd => {
      const name = (fd.name || '').trim();
      if (!name) { toast('اكتب اسم المهندس'); return false; }
      put('engineers', { id: e.id || rid(), created: e.created || Date.now(), name, phone: (fd.phone || '').trim(), gov: fd.gov, area: (fd.area || '').trim(), notes: (fd.notes || '').trim() });
      toast(isNew ? 'أُضيف المهندس' : 'حُفظت التعديلات');
    },
    extra: isNew ? '' : delBtn('eng-del', e.id, 'حذف المهندس')
  });
}

export function engView(id) {
  const e = byId('engineers', id); if (!e) return;
  const debt = derive().debt[id] || 0;
  const tx = sortTx(S.txns.filter(t => t.engId === id));
  const total = sumMain(tx.filter(t => t.type === 'sale')) - sumMain(tx.filter(t => t.type === 'refund'));
  const served = [...new Set(tx.map(t => t.forCenterId).filter(Boolean))].map(centerName);
  openView(`<div class="dlg-head"><h2>${esc(e.name)} <span class="tag">مهندس</span></h2><button type="button" class="close" data-act="close" aria-label="إغلاق">×</button></div>
  <dl class="kv"><dt>الهاتف</dt><dd>${contactLinks(e.phone)}</dd><dt>المحافظة</dt><dd>${esc(e.gov || '')}${e.area ? ' – ' + esc(e.area) : ''}</dd>
    <dt>مراكز يخدمها</dt><dd>${served.length ? served.map(x => `<span class="tag" style="margin:2px">${esc(x)}</span>`).join('') : '—'}</dd>${e.notes ? `<dt>ملاحظات</dt><dd>${esc(e.notes)}</dd>` : ''}</dl>
  ${partyStats(total, debt, 'إجمالي مشترياته')}
  <div class="list" style="margin-bottom:12px">${txRows(tx.slice(0, 15), 'لا توجد تعاملات مع هذا المهندس بعد.')}</div>
  <div class="dlg-foot"><button class="btn primary" data-act="new-tx" data-type="sale" data-eng="${esc(id)}">بيع لهذا المهندس</button>${debt > 0.0001 ? `<button class="btn" data-act="new-tx" data-type="receipt" data-eng="${esc(id)}">تحصيل دفعة</button>` : ''}<button class="btn" data-act="eng-edit" data-id="${esc(id)}">تعديل البيانات</button></div>`);
}

/* ---------- products ---------- */
export function prodForm(p) {
  const isNew = !p;
  p = p || { unit: L('units')[0] || '', category: L('prodCats')[0] || '', openQty: 0, minQty: 0 };
  const d = derive();
  openDlg(isNew ? 'مادة جديدة' : 'تعديل المادة', `
    <label class="f"><span>اسم المادة *</span><input name="name" value="${esc(p.name)}" placeholder="مثلاً: جل تبريد ليزر 5 كغ" autocomplete="off"></label>
    <div class="grid2"><label class="f"><span>الصنف</span><select name="category">${opt(L('prodCats'), p.category)}</select></label>
    <label class="f"><span>الوحدة</span><select name="unit">${opt(L('units'), p.unit)}</select></label></div>
    <div class="grid3"><label class="f"><span>سعر التكلفة</span><input name="cost" inputmode="decimal" dir="ltr" value="${esc(p.cost ?? '')}"></label>
    <label class="f"><span>سعر الجملة</span><input name="wprice" inputmode="decimal" dir="ltr" value="${esc(p.wprice ?? '')}"></label>
    <label class="f"><span>سعر المفرق</span><input name="price" inputmode="decimal" dir="ltr" value="${esc(p.price ?? '')}"></label></div>
    <div class="grid3"><label class="f"><span>${isNew ? 'الكمية الموجودة حالياً' : 'الكمية الافتتاحية'}</span><input name="openQty" inputmode="decimal" dir="ltr" value="${esc(p.openQty ?? 0)}"></label>
    <label class="f"><span>تنبيه عند الوصول إلى</span><input name="minQty" inputmode="decimal" dir="ltr" value="${esc(p.minQty ?? 0)}"></label>
    <label class="f"><span>أقرب تاريخ انتهاء</span><input type="date" name="expiry" value="${esc(p.expiry || '')}"></label></div>
    ${isNew ? '' : `<p class="muted small">الكمية الحالية: <b class="num">${fmtN(d.stock[p.id] || 0)}</b> ${esc(p.unit)}. لتغييرها سجّل عملية شراء أو بيع، أو عدّل الكمية الافتتاحية للتصحيح.</p>`}`,
  {
    onSave: fd => {
      const name = (fd.name || '').trim();
      if (!name) { toast('اكتب اسم المادة'); return false; }
      if (isNew && S.products.some(x => x.name.trim() === name)) { toast('توجد مادة بنفس الاسم'); return false; }
      const rec = { ...(isNew ? {} : clone(p)), id: p.id || rid(), created: p.created || Date.now(), name, category: fd.category, unit: fd.unit, cost: num(fd.cost), price: num(fd.price), wprice: num(fd.wprice), openQty: num(fd.openQty), minQty: num(fd.minQty) };
      if (fd.expiry) rec.expiry = fd.expiry; else delete rec.expiry;
      put('products', rec);
      toast(isNew ? 'أُضيفت المادة' : 'حُفظت التعديلات');
    },
    extra: isNew ? '' : delBtn('prod-del', p.id, 'حذف المادة')
  });
}

/* ---------- partners & capital ---------- */
export function partnerForm(p) {
  const isNew = !p;
  p = p || {};
  openDlg(isNew ? 'شريك جديد' : 'تعديل الشريك', `
    <label class="f"><span>اسم الشريك *</span><input name="name" value="${esc(p.name)}" autocomplete="off"></label>
    <label class="f"><span>رقم الهاتف</span><input name="phone" type="tel" dir="ltr" value="${esc(p.phone)}"></label>
    ${isNew ? `<div class="grid2"><label class="f"><span>رأس المال المدفوع</span><input name="amount" inputmode="decimal" dir="ltr"></label><label class="f"><span>تاريخ الدفع</span><input type="date" name="date" value="${today()}"></label></div>` : ''}`,
  {
    onSave: fd => {
      const name = (fd.name || '').trim();
      if (!name) { toast('اكتب اسم الشريك'); return false; }
      const id = p.id || rid();
      put('partners', { id, created: p.created || Date.now(), name, phone: (fd.phone || '').trim() });
      if (isNew && num(fd.amount) > 0) put('capital', { id: rid(), created: Date.now(), partnerId: id, type: 'in', amount: num(fd.amount), date: fd.date || today(), note: 'رأس المال الأولي' });
      toast(isNew ? 'أُضيف الشريك' : 'حُفظت التعديلات');
    },
    extra: isNew ? '' : delBtn('partner-del', p.id, 'حذف الشريك')
  });
}

export function capForm(c, partnerId, type) {
  const isNew = !c;
  c = c || { partnerId, type, date: today(), cur: UI.lastCur || mainCur() };
  const pt = partnerTotals().out[c.partnerId];
  openDlg((c.type === 'in' ? 'إيداع رأس مال' : 'إرجاع رأس مال') + ' – ' + esc(byId('partners', c.partnerId)?.name || ''), `
    <div class="grid2"><label class="f"><span>المبلغ *</span><input name="amount" inputmode="decimal" dir="ltr" value="${esc(c.amount ?? '')}"></label>
    <label class="f"><span>التاريخ</span><input type="date" name="date" value="${esc(c.date)}"></label></div>
    ${curField(c)}
    <label class="f"><span>ملاحظة</span><input name="note" value="${esc(c.note)}"></label>
    ${c.type === 'out' && pt ? `<p class="muted small">رأس ماله القائم حالياً: <b>${money(pt.net)}</b></p>` : ''}`,
  {
    onSave: fd => {
      if (num(fd.amount) <= 0) { toast('اكتب مبلغاً صحيحاً'); return false; }
      const rec = { ...clone(c), id: c.id || rid(), created: c.created || Date.now(), amount: num(fd.amount), date: fd.date || today(), note: (fd.note || '').trim() };
      if (!readCur(rec, fd)) return false;
      UI.lastCur = rec.cur;
      put('capital', rec);
      toast('سُجّلت الحركة');
    },
    extra: isNew ? '' : delBtn('cap-del', c.id, 'حذف الحركة')
  });
}

/* ---------- buyer / payer picker (sale & receipt) ---------- */
const cOpts = (sel, ph) => `<option value="">${ph}</option>` + S.centers.slice().sort(byName).map(c => `<option value="${esc(c.id)}" ${c.id === sel ? 'selected' : ''}>${esc(c.name)} – ${esc(c.gov || '')}</option>`).join('');
/** Customer picker: a center, an engineer, or another customer typed by name (sale, receipt, refund). */
export function partyHTML(t, type) {
  const bt = t.engId ? 'eng' : t.buyerName && !t.centerId ? 'other' : 'center';
  const engOpt = `<option value="">اختر المهندس</option>` + S.engineers.slice().sort(byName).map(e => `<option value="${esc(e.id)}" ${e.id === t.engId ? 'selected' : ''}>${esc(e.name)}</option>`).join('');
  return `<div class="f"><span class="lbl">${type === 'sale' ? 'البيع إلى' : type === 'refund' ? 'أُعيد المبلغ إلى' : 'التحصيل من'}</span><div class="seg" role="radiogroup">
      <label><input type="radio" name="buyer" value="center" ${bt === 'center' ? 'checked' : ''}><span>مركز</span></label>
      <label><input type="radio" name="buyer" value="eng" ${bt === 'eng' ? 'checked' : ''}><span>مهندس</span></label>
      <label><input type="radio" name="buyer" value="other" ${bt === 'other' ? 'checked' : ''}><span>عميل آخر</span></label></div></div>
  <div class="bx" data-bx="other" ${bt !== 'other' ? 'hidden' : ''}><label class="f"><span>اسم العميل *</span><input name="buyerName" list="buyerList" value="${esc(t.buyerName)}" placeholder="اسم غير موجود في قائمة المراكز والمهندسين" autocomplete="off"></label>
    <datalist id="buyerList">${buyerNames().map(n => `<option value="${esc(n)}"></option>`).join('')}</datalist></div>
  <div class="bx" data-bx="center" ${bt !== 'center' ? 'hidden' : ''}><label class="f"><span>المركز *</span><select name="centerId" id="pCenter">${cOpts(t.centerId, 'اختر المركز')}</select></label></div>
  <div class="bx" data-bx="eng" ${bt !== 'eng' ? 'hidden' : ''}>${S.engineers.length ? `<label class="f"><span>المهندس *</span><select name="engId" id="pEng">${engOpt}</select></label>${type === 'sale' ? `<label class="f"><span>لصالح مركز (اختياري)</span><select name="forCenterId">${cOpts(t.forCenterId, 'غير محدد')}</select></label>` : ''}` : '<p class="small muted">لا يوجد مهندسون بعد. أضفهم من صفحة المهندسين.</p>'}</div>`;
}
export function partyOk(fd) {
  if (fd.buyer === 'other') { if (!String(fd.buyerName || '').trim()) { toast('اكتب اسم العميل'); return false; } }
  else if (fd.buyer === 'eng') { if (!fd.engId) { toast('اختر المهندس'); return false; } }
  else if (!fd.centerId) { toast('اختر المركز'); return false; }
  return true;
}
export function setParty(rec, fd, withFor) {
  const eng = fd.buyer === 'eng', other = fd.buyer === 'other';
  rec.centerId = eng || other ? '' : fd.centerId;
  rec.engId = eng ? fd.engId : '';
  rec.forCenterId = eng && withFor ? (fd.forCenterId || '') : '';
  if (other) rec.buyerName = String(fd.buyerName || '').trim(); else delete rec.buyerName;
}
