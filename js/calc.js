/* Derived numbers. Everything here is computed from S on demand and never stored. */
import { S, num, ym, today, daysFromToday, centerName, engName, saleGov, EXPIRY_WARN_DAYS } from './core.js';

/** Amount actually paid on a purchase. Older purchases have no `paid` field: they were paid in full. */
export const purchasePaid = t => (t.paid == null || t.paid === '') ? num(t.total) : Math.min(num(t.paid), num(t.total));
export const supplierKey = s => String(s || '').trim() || 'مورّد غير محدد';

let cache = null, cacheVer = -1, version = 0;
/** Called by the store on every data change: records are replaced, never mutated in place. */
export const invalidate = () => { version++; };

/**
 * stock{pid}, debt{customerId} (owed to us), supDebt{supplier} (we owe), supBought{supplier},
 * cash, stockValue, totalDebt, totalSupDebt. Memoised until the next data change.
 */
export function derive() {
  if (cache && cacheVer === version) return cache;
  const stock = {}, debt = {}, supDebt = {}, supBought = {};
  let cash = 0;
  S.products.forEach(p => { stock[p.id] = num(p.openQty); });
  S.capital.forEach(c => { cash += c.type === 'in' ? num(c.amount) : -num(c.amount); });
  S.txns.forEach(t => {
    const tot = num(t.total);
    switch (t.type) {
      case 'sale': {
        (t.items || []).forEach(it => { stock[it.pid] = (stock[it.pid] || 0) - num(it.qty); });
        cash += num(t.paid);
        const ck = t.engId || t.centerId;
        if (ck) debt[ck] = (debt[ck] || 0) + tot - num(t.paid);
        break;
      }
      case 'purchase': {
        (t.items || []).forEach(it => { stock[it.pid] = (stock[it.pid] || 0) + num(it.qty); });
        const paid = purchasePaid(t);
        cash -= paid;
        const sk = supplierKey(t.supplier);
        supBought[sk] = (supBought[sk] || 0) + tot;
        supDebt[sk] = (supDebt[sk] || 0) + tot - paid;
        break;
      }
      case 'payment': {
        cash -= tot;
        const sk = supplierKey(t.supplier);
        supDebt[sk] = (supDebt[sk] || 0) - tot;
        break;
      }
      case 'expense': cash -= tot; break;
      case 'income': cash += tot; break;
      case 'receipt': {
        cash += tot;
        const ck = t.engId || t.centerId;
        if (ck) debt[ck] = (debt[ck] || 0) - tot;
        break;
      }
    }
  });
  let stockValue = 0;
  S.products.forEach(p => { stockValue += Math.max(0, stock[p.id] || 0) * num(p.cost); });
  let totalDebt = 0;
  Object.values(debt).forEach(v => { if (v > 0) totalDebt += v; });
  let totalSupDebt = 0;
  Object.values(supDebt).forEach(v => { if (v > 0) totalSupDebt += v; });
  cache = { stock, debt, supDebt, supBought, cash, stockValue, totalDebt, totalSupDebt };
  cacheVer = version;
  return cache;
}

/** Monthly profit & loss. Supplier payments and capital moves are cash flows, not P&L. */
export function monthStats(m) {
  const r = { sales: 0, cogs: 0, purchases: 0, expenses: 0, income: 0, collected: 0, salesCount: 0, supPaid: 0, expCat: {}, prod: {}, center: {}, gov: {} };
  S.txns.forEach(t => {
    if (ym(t.date) !== m) return;
    const tot = num(t.total);
    if (t.type === 'sale') {
      r.sales += tot; r.salesCount++; r.collected += num(t.paid);
      (t.items || []).forEach(it => {
        r.cogs += num(it.qty) * num(it.cost);
        const p = r.prod[it.pid] || (r.prod[it.pid] = { qty: 0, rev: 0 });
        p.qty += num(it.qty); p.rev += num(it.qty) * num(it.price);
      });
      const ck = t.engId || t.centerId;
      if (ck) r.center[ck] = (r.center[ck] || 0) + tot;
      const g = saleGov(t);
      r.gov[g] = (r.gov[g] || 0) + tot;
    } else if (t.type === 'purchase') { r.purchases += tot; r.supPaid += purchasePaid(t); }
    else if (t.type === 'payment') r.supPaid += tot;
    else if (t.type === 'expense') { const k = t.category || 'أخرى'; r.expenses += tot; r.expCat[k] = (r.expCat[k] || 0) + tot; }
    else if (t.type === 'income') r.income += tot;
    else if (t.type === 'receipt') r.collected += tot;
  });
  r.gross = r.sales - r.cogs;
  r.net = r.gross + r.income - r.expenses;
  return r;
}

/** Partner share = net capital / total net capital (negative nets count as zero). */
export function partnerTotals() {
  const out = {}; let total = 0;
  S.partners.forEach(p => { out[p.id] = { in: 0, out: 0, net: 0, share: 0 }; });
  S.capital.forEach(c => {
    const o = out[c.partnerId]; if (!o) return;
    if (c.type === 'in') o.in += num(c.amount); else o.out += num(c.amount);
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

export function txnTitle(t) {
  if (t.type === 'sale') return t.engId ? 'بيع إلى المهندس ' + engName(t.engId) + (t.forCenterId ? ' لصالح ' + centerName(t.forCenterId) : '') : 'بيع إلى ' + centerName(t.centerId);
  if (t.type === 'receipt') return 'تحصيل من ' + (t.engId ? 'المهندس ' + engName(t.engId) : centerName(t.centerId));
  if (t.type === 'purchase') return 'شراء' + (t.supplier ? ' من ' + t.supplier : '');
  if (t.type === 'payment') return 'سداد للمورّد ' + supplierKey(t.supplier);
  if (t.type === 'expense') return t.category || 'مصروف';
  return t.desc || 'وارد';
}
export const sign = t => ['sale', 'income', 'receipt'].includes(t.type) ? 1 : -1;
export const sortTx = a => a.slice().sort((x, y) => (y.date || '').localeCompare(x.date || '') || (y.created || 0) - (x.created || 0));
