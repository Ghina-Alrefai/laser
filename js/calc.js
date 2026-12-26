/*
 * Derived numbers. Everything here is computed from S on demand and never stored.
 * Cash is kept per currency box (as the owners' cash journals are). Profit, debts and stock value are in the
 * main currency: each record in the second currency is converted at its own rate (fx in core.js).
 */
import { S, num, ym, today, daysFromToday, centerName, engName, saleGov, byId, fmtN, curOf, fx, mainCur, secondCur, EXPIRY_WARN_DAYS } from './core.js';

/** Amount actually paid on a purchase. Older purchases have no `paid` field: they were paid in full. */
export const purchasePaid = t => (t.paid == null || t.paid === '') ? num(t.total) : Math.min(num(t.paid), num(t.total));
export const supplierKey = s => String(s || '').trim() || 'مورّد غير محدد';
/** Customer key of a sale, receipt or refund: a center/engineer id, or '~name' for a customer typed by name. */
export const custKey = t => t.engId || t.centerId || (t.buyerName ? '~' + t.buyerName : '');

/** Cash moved by one transaction, per currency: {cur: delta}. Used for the boxes and the box journal. */
export function cashEffect(t) {
  const c = curOf(t), tot = num(t.total), o = {};
  const add = (k, v) => { if (v) o[k] = (o[k] || 0) + v; };
  switch (t.type) {
    case 'sale': add(c, num(t.paid)); break;
    case 'purchase': add(c, -purchasePaid(t)); break;
    case 'payment': case 'expense': case 'refund': case 'dist': add(c, -tot); break;
    case 'income': case 'receipt': add(c, tot); break;
    case 'exchange': add(c, -tot); add(t.toCur || mainCur(), num(t.toTotal)); break;
  }
  return o;
}
/** Cash moved by a capital record. */
export const capEffect = c => ({ [curOf(c)]: c.type === 'in' ? num(c.amount) : -num(c.amount) });

let cache = null, cacheVer = -1, version = 0;
/** Called by the store on every data change: records are replaced, never mutated in place. */
export const invalidate = () => { version++; };

/**
 * stock{pid}, debt{customerKey} (owed to us), supDebt{supplier} (we owe; negative = paid in advance), supBought{supplier},
 * cashBy{currency} (each box in its own currency), cash (all boxes in the main currency at today's rate),
 * stockValue, totalDebt, totalSupDebt. Memoised until the next data change.
 */
export function derive() {
  if (cache && cacheVer === version) return cache;
  const stock = {}, debt = {}, supDebt = {}, supBought = {}, cashBy = { [mainCur()]: 0 };
  if (secondCur()) cashBy[secondCur()] = 0;
  const addCash = o => { for (const k in o) cashBy[k] = (cashBy[k] || 0) + o[k]; };
  S.products.forEach(p => { stock[p.id] = num(p.openQty); });
  S.capital.forEach(c => addCash(capEffect(c)));
  S.txns.forEach(t => {
    addCash(cashEffect(t));
    const f = fx(t), tot = num(t.total) * f;
    switch (t.type) {
      case 'sale': {
        (t.items || []).forEach(it => { stock[it.pid] = (stock[it.pid] || 0) - num(it.qty); });
        const ck = custKey(t);
        if (ck) debt[ck] = (debt[ck] || 0) + tot - num(t.paid) * f;
        break;
      }
      case 'purchase': {
        (t.items || []).forEach(it => { stock[it.pid] = (stock[it.pid] || 0) + num(it.qty); });
        const sk = supplierKey(t.supplier);
        supBought[sk] = (supBought[sk] || 0) + tot;
        supDebt[sk] = (supDebt[sk] || 0) + tot - purchasePaid(t) * f;
        break;
      }
      case 'payment': {
        const sk = supplierKey(t.supplier);
        supDebt[sk] = (supDebt[sk] || 0) - tot;
        break;
      }
      case 'receipt': {
        const ck = custKey(t);
        if (ck) debt[ck] = (debt[ck] || 0) - tot;
        break;
      }
    }
  });
  const rate = num(S.settings.rate);
  let cash = 0;
  for (const k in cashBy) cash += k === mainCur() ? cashBy[k] : rate > 0 ? cashBy[k] / rate : 0;
  let stockValue = 0;
  S.products.forEach(p => { stockValue += Math.max(0, stock[p.id] || 0) * num(p.cost); });
  let totalDebt = 0;
  Object.values(debt).forEach(v => { if (v > 0) totalDebt += v; });
  let totalSupDebt = 0;
  Object.values(supDebt).forEach(v => { if (v > 0) totalSupDebt += v; });
  cache = { stock, debt, supDebt, supBought, cashBy, cash, stockValue, totalDebt, totalSupDebt };
  cacheVer = version;
  return cache;
}

/**
 * Monthly profit & loss, in the main currency. Supplier payments, capital moves, currency exchange and profit
 * distribution are cash flows, not P&L. A purchase without item lines (amount only) is a direct cost of the month;
 * a purchase with items goes into stock and becomes cost when sold (cogs).
 */
export function monthStats(m) {
  const r = { sales: 0, refunds: 0, cogs: 0, direct: 0, purchases: 0, expenses: 0, income: 0, collected: 0, salesCount: 0, supPaid: 0, dist: 0, expCat: {}, prod: {}, center: {}, gov: {} };
  S.txns.forEach(t => {
    if (ym(t.date) !== m) return;
    const f = fx(t), tot = num(t.total) * f;
    if (t.type === 'sale') {
      r.sales += tot; r.salesCount++; r.collected += num(t.paid) * f;
      (t.items || []).forEach(it => {
        r.cogs += num(it.qty) * num(it.cost);
        const p = r.prod[it.pid] || (r.prod[it.pid] = { qty: 0, rev: 0 });
        p.qty += num(it.qty); p.rev += num(it.qty) * num(it.price) * f;
      });
      const ck = custKey(t);
      if (ck) r.center[ck] = (r.center[ck] || 0) + tot;
      const g = saleGov(t);
      r.gov[g] = (r.gov[g] || 0) + tot;
    } else if (t.type === 'refund') r.refunds += tot;
    else if (t.type === 'purchase') { r.purchases += tot; r.supPaid += purchasePaid(t) * f; if (!(t.items || []).length) r.direct += tot; }
    else if (t.type === 'payment') r.supPaid += tot;
    else if (t.type === 'expense') { const k = t.category || 'أخرى'; r.expenses += tot; r.expCat[k] = (r.expCat[k] || 0) + tot; }
    else if (t.type === 'income') r.income += tot;
    else if (t.type === 'receipt') r.collected += tot;
    else if (t.type === 'dist') r.dist += tot;
  });
  r.gross = r.sales - r.refunds - r.cogs - r.direct;
  r.net = r.gross + r.income - r.expenses;
  return r;
}

/**
 * share  = ownership of the capital: net capital / total net capital (negative nets count as zero).
 * profit = share of the profit: equal between partners, whatever each one paid in (the owners' agreement).
 * dist   = profit already paid out to the partner (a distribution with no partner is split equally).
 */
export function partnerTotals() {
  const out = {}, n = S.partners.length; let total = 0;
  S.partners.forEach(p => { out[p.id] = { in: 0, out: 0, net: 0, share: 0, profit: 1 / n, dist: 0 }; });
  S.capital.forEach(c => {
    const o = out[c.partnerId]; if (!o) return;
    const v = num(c.amount) * fx(c);
    if (c.type === 'in') o.in += v; else o.out += v;
  });
  S.txns.forEach(t => {
    if (t.type !== 'dist') return;
    const v = num(t.total) * fx(t);
    if (t.partnerId) { if (out[t.partnerId]) out[t.partnerId].dist += v; }
    else Object.values(out).forEach(o => { o.dist += v / n; });
  });
  Object.values(out).forEach(o => { o.net = o.in - o.out; total += Math.max(0, o.net); });
  Object.values(out).forEach(o => { o.share = total > 0 ? Math.max(0, o.net) / total : 0; });
  return { out, total };
}

/** Products whose stock is at or below their alert level. */
export const lowStock = d => S.products.filter(p => (d.stock[p.id] || 0) <= num(p.minQty));
/** Products with stock left whose expiry date is past or within EXPIRY_WARN_DAYS. */
export function expiring(d) {
  const lim = daysFromToday(EXPIRY_WARN_DAYS), now = today();
  return S.products
    .filter(p => p.expiry && p.expiry <= lim && (d.stock[p.id] || 0) > 0)
    .map(p => ({ p, expired: p.expiry < now }))
    .sort((a, b) => a.p.expiry.localeCompare(b.p.expiry));
}
export const suppliers = () => [...new Set(S.txns.filter(t => t.type === 'purchase' || t.type === 'payment').map(t => String(t.supplier || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar'));
/** Customers typed by name (not in the centers or engineers lists), for suggestions. */
export const buyerNames = () => [...new Set(S.txns.map(t => String(t.buyerName || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar'));

/** Who a sale, receipt or refund is with, as plain text. */
export function partyName(t) {
  if (t.engId) return 'المهندس ' + engName(t.engId) + (t.forCenterId ? ' لصالح ' + centerName(t.forCenterId) : '');
  if (t.centerId) return centerName(t.centerId);
  return t.buyerName || 'عميل غير محدد';
}
export function txnTitle(t) {
  if (t.type === 'sale') return 'بيع إلى ' + partyName(t);
  if (t.type === 'receipt') return 'تحصيل من ' + partyName(t);
  if (t.type === 'refund') return 'مرتجع من ' + partyName(t);
  if (t.type === 'purchase') return 'شراء' + (t.supplier ? ' من ' + t.supplier : '');
  if (t.type === 'payment') return 'سداد للمورّد ' + supplierKey(t.supplier);
  if (t.type === 'expense') return t.category || 'مصروف';
  if (t.type === 'exchange') return `تصريف ${fmtN(t.total)} ${curOf(t)} مقابل ${fmtN(t.toTotal)} ${t.toCur || mainCur()}`;
  if (t.type === 'dist') return 'توزيع أرباح' + (t.partnerId ? ' – ' + (byId('partners', t.partnerId)?.name || 'شريك محذوف') : ' على الشركاء');
  return t.desc || 'وارد';
}
/** +1 money in, −1 money out, 0 neither (currency exchange moves money between boxes). */
export const sign = t => t.type === 'exchange' ? 0 : ['sale', 'income', 'receipt'].includes(t.type) ? 1 : -1;
export const sortTx = a => a.slice().sort((x, y) => (y.date || '').localeCompare(x.date || '') || (y.created || 0) - (x.created || 0));
