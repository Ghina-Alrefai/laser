/* Page views. Each returns an HTML string; every stored value is escaped. */
import {
  S, UI, GOVS, TYPE_LABEL, LIST_META, CURRENCIES, KINDS, L, esc, num, fmtN, money, money2, thisMonth, monthName, ym,
  byId, byName, custName, prodName, devLabel, matches, APP_VERSION, mainCur, secondCur, curOf, fx
} from './core.js';
import { derive, monthStats, partnerTotals, txnTitle, sign, sortTx, lowStock, expiring, cashEffect, capEffect } from './calc.js';
import { runtime, readLocalData } from './store.js';
import { cloud } from './cloud.js';

const empty = (msg, btn = '') => `<div class="empty">${msg}${btn ? '<br>' + btn : ''}</div>`;
const tag = (cls, html) => `<span class="tag ${cls}">${html}</span>`;

/** Amount shown at the end of a row: signed, in the record's own currency. With `box`, the cash moved in that box. */
function amountEnd(delta, cur, bal) {
  return `<div class="end ${delta > 0 ? 'pos' : delta < 0 ? 'neg' : ''}">${delta > 0 ? '+' : delta < 0 ? '−' : ''}${money(Math.abs(delta), cur)}${bal != null ? `<div class="small muted">الرصيد <span class="num">${fmtN(bal)}</span></div>` : ''}</div>`;
}
function txRow(t, box, bal) {
  const due = t.type === 'sale' ? num(t.total) - num(t.paid) : t.type === 'purchase' && t.paid != null && t.paid !== '' ? num(t.total) - num(t.paid) : 0;
  let end;
  if (box) end = amountEnd(cashEffect(t)[box] || 0, box, bal);
  else if (t.type === 'exchange') end = `<div class="end"><span class="neg">−${money(t.total, curOf(t))}</span><br><span class="pos">+${money(t.toTotal, t.toCur || mainCur())}</span></div>`;
  else end = amountEnd(sign(t) * num(t.total), curOf(t));
  return `<button class="row" data-act="tx-edit" data-id="${esc(t.id)}">
      <div class="main"><div class="t">${esc(txnTitle(t))}</div>
        <div class="s">${tag(t.type, TYPE_LABEL[t.type] || '')} <span class="num">${esc(t.date)}</span>${due > 0.0001 ? ' ' + tag('low', 'آجل ' + fmtN(due)) : ''}${t.note ? ' | ' + esc(t.note) : ''}</div></div>
      ${end}</button>`;
}
function capRow(c, box, bal) {
  const d = (c.type === 'in' ? 1 : -1) * num(c.amount);
  return `<button class="row" data-act="cap-edit" data-id="${esc(c.id)}"><div class="main"><div class="t">${c.type === 'in' ? 'تمويل الصندوق (إيداع رأس مال)' : 'إرجاع رأس مال'} – ${esc(byId('partners', c.partnerId)?.name || 'شريك محذوف')}</div>
    <div class="s">${tag('capital', 'رأس مال')} <span class="num">${esc(c.date)}</span>${c.note ? ' | ' + esc(c.note) : ''}</div></div>${amountEnd(d, box || curOf(c), bal)}</button>`;
}
export function txRows(list, emptyMsg) {
  if (!list.length) return empty(emptyMsg);
  return list.map(t => txRow(t)).join('');
}

/* ---------- home ---------- */
export function vHome() {
  const d = derive(), ms = monthStats(thisMonth());
  const low = lowStock(d).slice(0, 8);
  const exp = expiring(d).slice(0, 8);
  const recent = sortTx(S.txns).slice(0, 7);
  const c1 = mainCur(), c2 = secondCur();
  const where = S.mode === 'db' ? 'في حسابك' : S.mode === 'cloud' ? 'في قاعدة البيانات' : 'على هذا الجهاز';
  const into = S.mode === 'db' ? 'إلى حسابك' : S.mode === 'cloud' ? 'إلى قاعدة البيانات' : 'إلى هذا الجهاز';
  const old = S.mode === 'cloud' && S.remoteEmpty ? readLocalData() : null;
  const oldCount = old ? KINDS.reduce((s, k) => s + (Array.isArray(old[k]) ? old[k].length : 0), 0) : 0;
  const welcome = S.remoteEmpty && KINDS.every(k => !S[k].length) ? `<div class="welcome no-print">
      <h2>ابدأ ببياناتك</h2>
      <p class="muted">لا توجد بيانات ${where} بعد. اختر ملف بياناتك لنقلها ${into}: الملف <span class="num">seed.json</span> من مجلد <span class="num">data</span> في مجلد التطبيق، أو أي نسخة احتياطية نزّلتها سابقاً. أو ابدأ من الصفر.</p>
      ${old ? `<p class="muted">وجدنا على هذا المتصفح بيانات من النسخة السابقة (<span class="num">${oldCount}</span> سجل). يمكنك رفعها مباشرة.</p>` : ''}
      <div class="row-btns">${old ? '<button class="btn primary" data-act="upload-local">رفع البيانات الموجودة على هذا المتصفح</button>' : ''}<label class="btn ${old ? '' : 'primary'}">اختيار ملف البيانات<input type="file" id="importFile" accept=".json,application/json" hidden></label></div>
    </div>` : '';
  return `${welcome}<section class="hero">
    <div class="biz">${S.settings.biz ? esc(S.settings.biz) + ' · ' : ''}${c2 ? 'صندوق ' + esc(c1) : 'رصيد الصندوق'}</div>
    <div class="cash ${d.cashBy[c1] < 0 ? 'neg' : ''}"><span class="num">${fmtN(d.cashBy[c1])}</span><span class="cur">${esc(c1)}</span></div>
    ${c2 ? `<div class="cash2">صندوق ${esc(c2)}: <b class="${d.cashBy[c2] < 0 ? 'neg' : ''}">${money(d.cashBy[c2], c2)}</b>${num(S.settings.rate) > 0 ? ` · المجموع ≈ ${money(d.cash)}` : ''}</div>` : ''}
    <div class="facts">
      <span>صافي ربح ${monthName(thisMonth())}: <b class="${ms.net < 0 ? 'neg' : ''}">${money(ms.net)}</b></span>
      <span>ديون العملاء: <b>${money(d.totalDebt)}</b></span>
      ${d.totalSupDebt > 0.0001 ? `<span>علينا للموردين: <b class="neg">${money(d.totalSupDebt)}</b></span>` : ''}
    </div>
  </section>
  <div class="quick no-print">
    <button class="btn primary" data-act="new-tx" data-type="sale">بيع جديد<span>فاتورة لمركز أو مهندس</span></button>
    <button class="btn" data-act="new-tx" data-type="purchase">شراء بضاعة<span>إدخال للمخزون</span></button>
    <button class="btn" data-act="new-tx" data-type="expense">مصروف<span>إيجار، نقل، رواتب…</span></button>
    <button class="btn" data-act="new-tx" data-type="receipt">تحصيل دين<span>دفعة من عميل</span></button>
    <button class="btn" data-act="new-tx" data-type="income">وارد آخر<span>دخل خارج المبيعات</span></button>
    ${c2 ? `<button class="btn" data-act="new-tx" data-type="exchange">تصريف عملة<span>بين صندوق ${esc(c1)} و${esc(c2)}</span></button>` : ''}
  </div>
  <div class="stats">
    <div class="stat"><div class="l">مبيعات الشهر</div><div class="v">${money(ms.sales)}</div></div>
    <div class="stat"><div class="l">مصاريف الشهر</div><div class="v">${money(ms.expenses)}</div></div>
    <div class="stat"><div class="l">قيمة المخزون بالتكلفة</div><div class="v">${money(d.stockValue)}</div></div>
    <div class="stat"><div class="l">عدد المراكز</div><div class="v"><span class="num">${S.centers.length}</span></div></div>
  </div>
  ${exp.length ? `<div class="section"><header><h2>صلاحية تنتهي قريباً</h2><button class="btn link" data-go="stock">المخزون</button></header>
    <div class="list">${exp.map(({ p, expired }) => `<button class="row" data-act="prod-edit" data-id="${esc(p.id)}"><div class="main"><div class="t">${esc(p.name)}</div><div class="s">الكمية <span class="num">${fmtN(d.stock[p.id] || 0)}</span> ${esc(p.unit || '')}</div></div><div class="end">${tag(expired ? 'low' : 'warn', (expired ? 'منتهية ' : 'تنتهي ') + `<span class="num">${esc(p.expiry)}</span>`)}</div></button>`).join('')}</div></div>` : ''}
  <div class="section"><header><h2>مواد قاربت على النفاد</h2><button class="btn link" data-go="stock">كل المخزون</button></header>
    <div class="list">${low.length ? low.map(p => `<button class="row" data-act="prod-edit" data-id="${esc(p.id)}"><div class="main"><div class="t">${esc(p.name)}</div><div class="s">الحد الأدنى <span class="num">${fmtN(p.minQty)}</span></div></div><div class="end">${tag('low', `<span class="num">${fmtN(d.stock[p.id] || 0)}</span> ${esc(p.unit || '')}`)}</div></button>`).join('') : empty('كل المواد فوق الحد الأدنى.')}</div></div>
  <div class="section"><header><h2>آخر الحركات</h2><button class="btn link" data-go="moves">كل الحركات</button></header>
    <div class="list">${txRows(recent, 'لا توجد حركات بعد. ابدأ بإضافة المواد والمراكز، ثم سجّل أول عملية بيع.')}</div></div>`;
}

/* ---------- centers ---------- */
export function vCenters() {
  const d = derive();
  const list = S.centers
    .filter(c => (!UI.gov || c.gov === UI.gov) && matches(UI.q, c.name, c.contact, c.phone, c.area, c.address, (c.devices || []).join(' ')))
    .sort(byName);
  return `<div class="page-head"><h1>المراكز</h1><div class="row-btns no-print">
      <button class="btn" data-act="xl-menu" data-kind="centers">Excel</button>
      <button class="btn primary" data-act="center-new">إضافة مركز</button></div></div>
  <div class="toolbar"><input type="search" id="q" placeholder="بحث بالاسم أو الهاتف أو الجهاز" value="${esc(UI.q)}" autocomplete="off">
    <select id="govf" aria-label="المحافظة"><option value="">كل المحافظات</option>${GOVS.map(g => `<option ${UI.gov === g ? 'selected' : ''}>${g}</option>`).join('')}</select></div>
  <div class="list">${list.length ? list.map(c => {
    const debt = d.debt[c.id] || 0;
    const devs = c.devices || [];
    return `<button class="row" data-act="center-view" data-id="${esc(c.id)}"><div class="main"><div class="t">${esc(c.name)}</div>
      <div class="s">${esc(c.gov || '')}${c.area ? ' – ' + esc(c.area) : ''}${devs.length ? ' | ' + esc(devs.slice(0, 3).map(x => devLabel(c, x)).join('، ')) + (devs.length > 3 ? '…' : '') : ''}</div></div>
      <div class="end">${debt > 0.0001 ? tag('low', 'دين ' + fmtN(debt)) : ''}</div></button>`;
  }).join('') : empty(S.centers.length ? 'لا نتائج مطابقة للبحث.' : 'لم تُضف أي مراكز بعد.', S.centers.length ? '' : '<button class="btn primary" data-act="center-new">إضافة أول مركز</button>')}</div>
  <p class="muted small">${list.length} من ${S.centers.length} مركز</p>`;
}

/* ---------- engineers ---------- */
export function vEngineers() {
  const d = derive(), sales = {};
  S.txns.forEach(t => { if (t.type === 'sale' && t.engId) sales[t.engId] = (sales[t.engId] || 0) + num(t.total) * fx(t); });
  const list = S.engineers.filter(e => matches(UI.q, e.name, e.phone, e.area, e.gov)).sort(byName);
  return `<div class="page-head"><h1>المهندسون</h1><button class="btn primary no-print" data-act="eng-new">إضافة مهندس</button></div>
  <p class="muted small">المهندسون الذين يشترون منك ويبيعون للمراكز. عند البيع لأحدهم اختر «مهندس» في فاتورة البيع.</p>
  <div class="toolbar"><input type="search" id="q" placeholder="بحث بالاسم أو الهاتف" value="${esc(UI.q)}" autocomplete="off"></div>
  <div class="list">${list.length ? list.map(e => {
    const debt = d.debt[e.id] || 0;
    return `<button class="row" data-act="eng-view" data-id="${esc(e.id)}"><div class="main"><div class="t">${esc(e.name)}</div>
      <div class="s">${esc(e.gov || '')}${e.area ? ' – ' + esc(e.area) : ''} | مشترياته ${fmtN(sales[e.id] || 0)}</div></div>
      <div class="end">${debt > 0.0001 ? tag('low', 'دين ' + fmtN(debt)) : ''}</div></button>`;
  }).join('') : empty(S.engineers.length ? 'لا نتائج مطابقة.' : 'لم تُضف أي مهندسين بعد.', S.engineers.length ? '' : '<button class="btn primary" data-act="eng-new">إضافة أول مهندس</button>')}</div>`;
}

/* ---------- stock & suppliers ---------- */
export function vStock() {
  const d = derive();
  const list = S.products.filter(p => matches(UI.q, p.name, p.category)).sort(byName);
  const exp = new Map(expiring(d).map(x => [x.p.id, x.expired]));
  const sups = Object.keys(d.supBought).sort((a, b) => (d.supDebt[b] || 0) - (d.supDebt[a] || 0) || a.localeCompare(b, 'ar'));
  return `<div class="page-head"><h1>المخزون</h1><div class="row-btns no-print">
      <button class="btn" data-act="xl-menu" data-kind="products">Excel</button>
      <button class="btn primary" data-act="prod-new">إضافة مادة</button></div></div>
  <div class="stats">
    <div class="stat"><div class="l">عدد المواد</div><div class="v"><span class="num">${S.products.length}</span></div></div>
    <div class="stat"><div class="l">قيمة المخزون بالتكلفة</div><div class="v">${money(d.stockValue)}</div></div>
    <div class="stat"><div class="l">علينا للموردين</div><div class="v ${d.totalSupDebt > 0.0001 ? 'neg' : ''}">${money(d.totalSupDebt)}</div></div>
  </div>
  <div class="toolbar"><input type="search" id="q" placeholder="بحث عن مادة أو صنف" value="${esc(UI.q)}" autocomplete="off"></div>
  <div class="list">${list.length ? list.map(p => {
    const s = d.stock[p.id] || 0, low = s <= num(p.minQty), ex = exp.get(p.id);
    return `<button class="row" data-act="prod-edit" data-id="${esc(p.id)}"><div class="main"><div class="t">${esc(p.name)}</div>
      <div class="s">${esc(p.category || '')} | تكلفة ${fmtN(p.cost)} | جملة ${fmtN(p.wprice)} | مفرق ${fmtN(p.price)}${ex !== undefined ? ' ' + tag(ex ? 'low' : 'warn', (ex ? 'منتهية ' : 'تنتهي ') + esc(p.expiry)) : ''}</div></div>
      <div class="end">${tag(low ? 'low' : '', `<span class="num">${fmtN(s)}</span> ${esc(p.unit || '')}`)}</div></button>`;
  }).join('') : empty(S.products.length ? 'لا نتائج مطابقة.' : 'أضف المواد التي تتعامل بها مع كمياتها الحالية.', S.products.length ? '' : '<button class="btn primary" data-act="prod-new">إضافة أول مادة</button>')}</div>
  <p class="muted small">الكمية الحالية = الكمية الافتتاحية + المشتريات − المبيعات. التكلفة تُحدَّث تلقائياً بالمتوسط المرجّح عند كل عملية شراء.</p>
  <div class="section"><header><h2>حسابات الموردين</h2><button class="btn link no-print" data-act="new-tx" data-type="payment">سداد لمورّد</button></header>
    <div class="list">${sups.length ? sups.map(s => {
      const debt = d.supDebt[s] || 0;
      return `<div class="row static"><div class="main"><div class="t">${esc(s)}</div><div class="s">مشتريات <span class="num">${fmtN(d.supBought[s])}</span></div></div>
        <div class="end row-btns">${debt > 0.0001 ? tag('low', 'علينا ' + fmtN(debt)) + ` <button class="btn sm no-print" data-act="new-tx" data-type="payment" data-supplier="${esc(s)}">سداد</button>` : tag('', 'مسدّد')}</div></div>`;
    }).join('') : empty('تظهر هنا حسابات الموردين بعد تسجيل أول عملية شراء. سجّل المبلغ المدفوع فعلاً في فاتورة الشراء، ويبقى الباقي ديناً للمورّد.')}</div></div>`;
}

/* ---------- moves ---------- */
export function vMoves() {
  const boxes = [mainCur(), secondCur()].filter(Boolean);
  const box = boxes.includes(UI.mcur) ? UI.mcur : '';
  const months = [...new Set([...S.txns, ...S.capital].map(t => ym(t.date)).filter(Boolean))].sort().reverse();
  // A box selected: that currency's cash journal (as the owners' Excel), with partners' funding and a running balance.
  let all = S.txns.map(r => ({ r, cap: false }));
  if (box) all = all.filter(e => cashEffect(e.r)[box]).concat(S.capital.filter(c => curOf(c) === box).map(r => ({ r, cap: true })));
  const bal = {};
  if (box) {
    let run = 0;
    all.slice().sort((a, b) => (a.r.date || '').localeCompare(b.r.date || '') || (a.r.created || 0) - (b.r.created || 0))
      .forEach(e => { run += (e.cap ? capEffect(e.r) : cashEffect(e.r))[box] || 0; bal[e.r.id] = run; });
  }
  const title = e => e.cap ? 'تمويل رأس مال ' + (byId('partners', e.r.partnerId)?.name || '') : txnTitle(e.r);
  const list = all.filter(e => (!UI.mtype || (UI.mtype === 'capital' ? e.cap : !e.cap && e.r.type === UI.mtype)) && (!UI.mmonth || ym(e.r.date) === UI.mmonth) && matches(UI.mq, title(e), e.r.note, e.r.date))
    .sort((a, b) => (b.r.date || '').localeCompare(a.r.date || '') || (b.r.created || 0) - (a.r.created || 0));
  let inn = 0, out = 0;
  list.forEach(e => {
    if (box) { const v = (e.cap ? capEffect(e.r) : cashEffect(e.r))[box] || 0; if (v > 0) inn += v; else out -= v; return; }
    const s = sign(e.r), v = num(e.r.total) * fx(e.r);
    if (s > 0) inn += v; else if (s < 0) out += v;
  });
  const sumCur = box || mainCur();
  const shown = list.slice(0, 300);
  const labels = { sale: 'بيع جديد', purchase: 'شراء', expense: 'مصروف', receipt: 'تحصيل دين', income: 'وارد آخر', payment: 'سداد مورّد', refund: 'مرتجع', exchange: 'تصريف عملة', dist: 'توزيع أرباح' };
  if (!secondCur()) delete labels.exchange;
  return `<div class="page-head"><h1>الحركات اليومية</h1></div>
  <div class="quick no-print">${Object.keys(labels).map(k => `<button class="btn ${k === 'sale' ? 'primary' : ''}" data-act="new-tx" data-type="${k}">${labels[k]}</button>`).join('')}</div>
  <div class="toolbar">
    <input type="search" id="mq" placeholder="بحث باسم العميل أو المورّد أو الملاحظة" value="${esc(UI.mq)}" autocomplete="off">
    ${boxes.length > 1 ? `<select id="mcur" aria-label="الصندوق"><option value="">كل الحركات</option>${boxes.map(c => `<option value="${esc(c)}" ${box === c ? 'selected' : ''}>يومية صندوق ${esc(c)}</option>`).join('')}</select>` : ''}
    <select id="mtype" aria-label="النوع"><option value="">كل الأنواع</option>${Object.entries(TYPE_LABEL).map(([k, v]) => `<option value="${k}" ${UI.mtype === k ? 'selected' : ''}>${v}</option>`).join('')}${box ? `<option value="capital" ${UI.mtype === 'capital' ? 'selected' : ''}>تمويل رأس مال</option>` : ''}</select>
    <select id="mmonth" aria-label="الشهر"><option value="">كل الأشهر</option>${months.map(m => `<option value="${m}" ${UI.mmonth === m ? 'selected' : ''}>${monthName(m)}</option>`).join('')}</select></div>
  <p class="small muted">${list.length} حركة · داخل: <b class="pos">${money(inn, sumCur)}</b> &nbsp; خارج: <b class="neg">${money(out, sumCur)}</b>${box ? ` &nbsp; رصيد الصندوق: <b>${money(derive().cashBy[box] || 0, box)}</b>` : secondCur() ? ' <span class="muted">(بالـ' + esc(mainCur()) + '، ما كان بعملة أخرى محوّل بسعر يومه)</span>' : ''}</p>
  <div class="list">${shown.length ? shown.map(e => e.cap ? capRow(e.r, box, bal[e.r.id]) : txRow(e.r, box, box ? bal[e.r.id] : null)).join('') : empty('لا توجد حركات بهذا التصنيف.')}</div>
  ${list.length > shown.length ? `<p class="muted small">يظهر أحدث ${shown.length} حركة. استخدم البحث أو اختر شهراً لرؤية الباقي.</p>` : ''}`;
}

/* ---------- partners ---------- */
export function vPartners() {
  const { out, total } = partnerTotals(), ms = monthStats(thisMonth());
  const moves = S.capital.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.created || 0) - (a.created || 0));
  return `<div class="page-head"><h1>الشركاء ورأس المال</h1><button class="btn primary no-print" data-act="partner-new">إضافة شريك</button></div>
  <div class="stats"><div class="stat"><div class="l">رأس المال القائم</div><div class="v">${money(total)}</div></div>
    <div class="stat"><div class="l">ربح ${monthName(thisMonth())}</div><div class="v ${ms.net < 0 ? 'neg' : ''}">${money(ms.net)}</div></div></div>
  <div class="section"><div class="list">${S.partners.length ? S.partners.slice().sort(byName).map(p => {
    const o = out[p.id];
    return `<div class="row static wrap"><div class="main"><div class="t">${esc(p.name)}</div>
      <div class="s">أودع ${fmtN(o.in)} | استرد ${fmtN(o.out)} | القائم <b>${fmtN(o.net)}</b> (<span class="num">${(o.share * 100).toFixed(1)}%</span> من رأس المال)</div>
      <div class="s">حصته من الربح <span class="num">${(o.profit * 100).toFixed(0)}%</span> | من ربح هذا الشهر ${fmtN(ms.net * o.profit)}${o.dist ? ` | وُزّع عليه حتى الآن ${fmtN(o.dist)}` : ''}</div>
      <div class="bar-track"><div class="bar-fill" style="width:${(o.share * 100).toFixed(1)}%"></div></div></div>
      <div class="end no-print row-btns"><button class="btn sm" data-act="cap-new" data-type="in" data-id="${esc(p.id)}">إيداع</button><button class="btn sm" data-act="cap-new" data-type="out" data-id="${esc(p.id)}">إرجاع</button><button class="btn sm" data-act="partner-edit" data-id="${esc(p.id)}">تعديل</button></div></div>`;
  }).join('') : empty('أضف الشركاء ثم سجّل مساهمة كل منهم في رأس المال.', '<button class="btn primary" data-act="partner-new">إضافة شريك</button>')}</div></div>
  <div class="section"><header><h2>سجل حركات رأس المال</h2></header><div class="list">${moves.length ? moves.map(c => `<button class="row" data-act="cap-edit" data-id="${esc(c.id)}"><div class="main"><div class="t">${c.type === 'in' ? 'إيداع' : 'إرجاع رأس مال'} – ${esc(byId('partners', c.partnerId)?.name || 'شريك محذوف')}</div><div class="s"><span class="num">${esc(c.date)}</span>${c.note ? ' | ' + esc(c.note) : ''}</div></div><div class="end ${c.type === 'in' ? 'pos' : 'neg'}">${c.type === 'in' ? '+' : '−'}${money(c.amount, curOf(c))}</div></button>`).join('') : empty('لا توجد حركات بعد.')}</div></div>
  <p class="muted small">نسبة رأس المال = رأس مال الشريك القائم ÷ مجموع رأس المال القائم (الشريط يوضّحها). الربح يُقسم بالتساوي بين الشركاء مهما كان رأس مال كل منهم. إرجاع رأس المال يُخصم من الصندوق ومن رأس مال الشريك.</p>`;
}

/* ---------- monthly report ---------- */
export function vReports() {
  const m = UI.rmonth || thisMonth(), r = monthStats(m), { out } = partnerTotals(), d = derive();
  const top = (o, max = 10) => Object.entries(o).sort((a, b) => (b[1].rev ?? b[1]) - (a[1].rev ?? a[1])).slice(0, max);
  const prod = top(r.prod), cen = top(r.center), gov = top(r.gov), exp = top(r.expCat, 20);
  const maxC = cen.length ? cen[0][1] : 1;
  return `<div class="page-head"><h1>التقرير الشهري</h1><div class="no-print row-btns"><input type="month" id="rmonth" value="${m}" style="width:auto" aria-label="الشهر">
    <button class="btn" data-act="print">${runtime.embedded ? 'تنزيل التقرير' : 'طباعة'}</button></div></div>
  <div id="report">
  <p class="muted">${esc(S.settings.biz || '')} – ${monthName(m)}</p>
  <div class="section"><div class="list scroll"><table class="rep">
    <tr><th>البند</th><th style="text-align:left">المبلغ</th></tr>
    <tr><td>المبيعات (${r.salesCount} فاتورة)</td><td class="n">${money(r.sales)}</td></tr>
    ${r.refunds ? `<tr><td>المرتجعات</td><td class="n neg">−${money(r.refunds)}</td></tr>` : ''}
    <tr><td>تكلفة البضاعة المباعة</td><td class="n neg">−${money(r.cogs)}</td></tr>
    ${r.direct ? `<tr><td>مشتريات وتكاليف مباشرة (مسجّلة بالمبلغ فقط)</td><td class="n neg">−${money(r.direct)}</td></tr>` : ''}
    <tr><td><b>مجمل الربح</b></td><td class="n"><b>${money(r.gross)}</b></td></tr>
    <tr><td>واردات أخرى</td><td class="n pos">+${money(r.income)}</td></tr>
    <tr><td>المصاريف</td><td class="n neg">−${money(r.expenses)}</td></tr>
    <tr class="total"><td>صافي الربح</td><td class="n ${r.net < 0 ? 'neg' : 'pos'}">${money(r.net)}</td></tr>
  </table></div></div>
  <div class="stats">
    <div class="stat"><div class="l">المحصّل نقداً</div><div class="v">${money(r.collected)}</div></div>
    <div class="stat"><div class="l">المشتريات</div><div class="v">${money(r.purchases)}</div></div>
    <div class="stat"><div class="l">المدفوع للموردين</div><div class="v">${money(r.supPaid)}</div></div>
    <div class="stat"><div class="l">ديون العملاء (الإجمالي)</div><div class="v">${money(d.totalDebt)}</div></div>
    <div class="stat"><div class="l">علينا للموردين</div><div class="v">${money(d.totalSupDebt)}</div></div>
    ${Object.keys(d.cashBy).map(c => `<div class="stat"><div class="l">صندوق ${esc(c)} الآن</div><div class="v">${money(d.cashBy[c], c)}</div></div>`).join('')}
    ${r.dist ? `<div class="stat"><div class="l">وُزّع على الشركاء هذا الشهر</div><div class="v">${money(r.dist)}</div></div>` : ''}
  </div>
  ${secondCur() ? `<p class="muted small">المبالغ بالـ${esc(mainCur())}. ما دُفع أو قُبض بالـ${esc(secondCur())} محوّل بسعر الصرف المسجّل في حركته.</p>` : ''}
  ${S.partners.length ? `<div class="section"><header><h2>توزيع الربح على الشركاء</h2></header><div class="list scroll"><table class="rep"><tr><th>الشريك</th><th>النسبة</th><th style="text-align:left">الحصة</th></tr>${S.partners.map(p => `<tr><td>${esc(p.name)}</td><td><span class="num">${(out[p.id].profit * 100).toFixed(0)}%</span></td><td class="n">${money(r.net * out[p.id].profit)}</td></tr>`).join('')}</table></div></div>` : ''}
  <div class="section"><header><h2>المصاريف حسب البند</h2></header><div class="list scroll">${exp.length ? `<table class="rep">${exp.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="n">${money(v)}</td></tr>`).join('')}</table>` : empty('لا مصاريف هذا الشهر.')}</div></div>
  <div class="section"><header><h2>الأكثر مبيعاً</h2></header><div class="list scroll">${prod.length ? `<table class="rep"><tr><th>المادة</th><th>الكمية</th><th style="text-align:left">القيمة</th></tr>${prod.map(([k, v]) => `<tr><td>${esc(prodName(k))}</td><td><span class="num">${fmtN(v.qty)}</span></td><td class="n">${money(v.rev)}</td></tr>`).join('')}</table>` : empty('لا مبيعات هذا الشهر.')}</div></div>
  <div class="section"><header><h2>المبيعات حسب العميل</h2></header><div class="list">${cen.length ? cen.map(([k, v]) => `<div class="row static"><div class="main"><div class="t">${esc(custName(k))}</div><div class="bar-track"><div class="bar-fill" style="width:${(v / maxC * 100).toFixed(1)}%"></div></div></div><div class="end">${money(v)}</div></div>`).join('') : empty('لا مبيعات هذا الشهر.')}</div></div>
  <div class="section"><header><h2>المبيعات حسب المحافظة</h2></header><div class="list scroll">${gov.length ? `<table class="rep">${gov.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="n">${money(v)}</td></tr>`).join('')}</table>` : empty('لا مبيعات هذا الشهر.')}</div></div>
  </div>`;
}

/* ---------- settings ---------- */
export function vPrefs() {
  const st = S.settings;
  return `<div class="page-head"><h1>الإعدادات</h1></div>
  <form id="prefsForm" class="section narrow">
    <label class="f"><span>اسم العمل</span><input name="biz" value="${esc(st.biz)}" placeholder="مثلاً: Pro Laser Medical"></label>
    <label class="f"><span>العملة المعتمدة في الحسابات</span><select name="cur">${CURRENCIES.map(c => `<option ${st.cur === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
    <div class="grid2">
      <label class="f"><span>العملة الثانية (صندوق ثانٍ)</span><select name="cur2"><option value="">بدون</option>${CURRENCIES.map(c => `<option ${st.cur2 === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
      <label class="f"><span>سعر الصرف الحالي (1 ${esc(st.cur)} = ؟)</span><input name="rate" inputmode="decimal" dir="ltr" value="${num(st.rate) || ''}" placeholder="مثلاً 13000"></label>
    </div>
    <p class="muted small" style="margin-top:-4px">لكل عملة صندوق خاص، وكل حركة تُسجّل بعملتها. الأرباح والديون تُحسب بالعملة المعتمدة، والحركة بالعملة الثانية تُحوَّل بسعر يومها. سعر الصرف الحالي يُقترح في النماذج، ويتحدّث وحده مع كل عملية تصريف جديدة.</p>
    <button class="btn primary" type="submit">حفظ الإعدادات</button>
  </form>
  <div class="section" id="lists"><header><h2>القوائم والاختيارات</h2></header>
  <p class="muted small">هذه القوائم تظهر كخيارات عند إضافة المواد والمراكز والمصاريف. اضغط على أي عنصر لتعديل اسمه (يتعدّل أيضاً في السجلات السابقة)، وعلى × لحذفه.</p>
  <div class="lists-grid">${LIST_META.map(([k, title, ph]) => `<div class="listbox"><h3>${title} <span class="muted small">(${L(k).length})</span></h3>
    <div class="chips">${L(k).map((v, i) => `<span class="ed-chip"><button type="button" class="ed-name" data-act="list-ren" data-key="${k}" data-i="${i}">${esc(v)}</button><button type="button" class="ed-x" data-act="list-del" data-key="${k}" data-i="${i}" aria-label="حذف ${esc(v)}">×</button></span>`).join('') || '<span class="muted small">القائمة فارغة.</span>'}</div>
    <div class="addrow"><input id="add_${k}" data-addkey="${k}" placeholder="${ph}" aria-label="${ph}"><button type="button" class="btn sm" data-act="list-add" data-key="${k}">إضافة</button></div></div>`).join('')}</div>
  </div>
  <div class="section narrow"><header><h2>استيراد من Excel</h2></header>
    <p class="muted small">أضف المراكز أو المواد دفعة واحدة من ملف Excel. نزّل النموذج، املأه، ثم اختر الملف. السجلات الموجودة بنفس الاسم تُحدَّث ولا تتكرر.</p>
    <div class="row-btns"><button class="btn" data-act="xl-menu" data-kind="centers">المراكز</button><button class="btn" data-act="xl-menu" data-kind="products">المواد</button></div>
  </div>
  <div class="section narrow"><header><h2>النسخ الاحتياطي</h2></header>
    <p class="muted small">احفظ ملفاً بكل بياناتك، أو استعد بيانات من ملف سابق (الاستعادة تضيف السجلات وتستبدل المتطابق منها).</p>
    <div class="row-btns"><button class="btn" data-act="export">تنزيل نسخة احتياطية</button><label class="btn">استعادة من ملف<input type="file" id="importFile" accept=".json,application/json" hidden></label></div>
  </div>
  ${S.mode === 'cloud' ? accountBox() : ''}
  <p class="muted small">مكان الحفظ: ${S.mode === 'db' ? 'حسابك في Claude، خاص بك ولا يراه غيرك حتى لو شاركت رابط التطبيق.' : S.mode === 'cloud' ? 'قاعدة البيانات على Cloudflare، مشتركة بين حسابات العمل، مع نسخة على هذا الجهاز للعمل دون إنترنت.' : 'هذا المتصفح فقط. نزّل نسخة احتياطية بانتظام.'} · الإصدار <span class="num">${APP_VERSION}</span></p>`;
}


/* ---------- cloud: account, sign-in, first start offline ---------- */
const timeAgo = t => {
  if (!t) return 'لم تتم بعد';
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? 'الآن' : m < 60 ? `قبل ${m} دقيقة` : new Date(t).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' });
};
function accountBox() {
  return `<div class="section narrow"><header><h2>الحساب والمزامنة</h2></header>
    <div class="list"><div class="row static"><div class="main"><div class="t">مسجّل الدخول باسم <span class="num">${esc(cloud.user)}</span></div>
      <div class="s">${cloud.online ? 'متصل' : 'دون اتصال'} · آخر مزامنة: ${esc(timeAgo(cloud.lastSync))}${cloud.pending ? ` · <b class="neg">${cloud.pending} تغيير بانتظار الرفع</b>` : ' · كل التغييرات مرفوعة'}</div></div></div></div>
    <div class="row-btns" style="margin-top:10px"><button class="btn" data-act="sync-now">مزامنة الآن</button><button class="btn" data-act="logout">تسجيل الخروج</button></div>
  </div>`;
}
export function vLogin() {
  return `<form id="loginForm" class="login" novalidate>
    <div class="login-head"><div class="logo" role="img" aria-label="Pro Laser Medical"></div></div>
    <h1>تسجيل الدخول</h1>
    <label class="f"><span>اسم المستخدم</span><input name="user" autocomplete="username" autocapitalize="none" spellcheck="false" dir="ltr" required></label>
    <label class="f"><span>كلمة السر</span><input name="pass" type="password" autocomplete="current-password" dir="ltr" required></label>
    <p class="small neg" id="loginErr" role="alert"></p>
    <button class="btn primary" type="submit">دخول</button>
    <p class="muted small">بعد أول دخول يعمل التطبيق على هذا الجهاز حتى دون إنترنت.</p>
  </form>`;
}
export function vNoConnection() {
  return `<div class="login"><div class="login-head"><div class="logo" role="img" aria-label="Pro Laser Medical"></div></div>
    <h1>لا يوجد اتصال</h1>
    <p class="muted">يحتاج أول فتح للتطبيق على هذا الجهاز إلى اتصال بالإنترنت لتسجيل الدخول وتنزيل البيانات. بعدها يعمل دون إنترنت.</p>
    <button class="btn primary" data-act="retry-start">إعادة المحاولة</button></div>`;
}
