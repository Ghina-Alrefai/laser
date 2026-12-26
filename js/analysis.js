/* Analysis page and its small SVG/HTML charts. */
import { S, UI, GOVS, L, esc, num, fmtN, money, pad, ym, thisMonth, shortMonth, dq, custName, prodName, saleGov, daysFromToday, fx, DORMANT_DAYS } from './core.js';
import { derive, monthStats, custKey } from './calc.js';

const CC = ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)', 'var(--c5)', 'var(--c6)'];
const compact = n => { const a = Math.abs(n); return a >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : a >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'k' : fmtN(Math.round(n)); };
const empty = m => `<div class="empty">${m}</div>`;

function lastMonths(n) {
  const out = [], d = new Date();
  for (let i = n - 1; i >= 0; i--) { const x = new Date(d.getFullYear(), d.getMonth() - i, 1); out.push(x.getFullYear() + '-' + pad(x.getMonth() + 1)); }
  return out;
}
function allMonths() {
  const ms = S.txns.map(t => ym(t.date)).filter(Boolean).sort();
  if (!ms.length) return lastMonths(6);
  const out = [], end = thisMonth();
  let [y, m] = ms[0].split('-').map(Number), cur = ms[0];
  while (cur <= end && out.length < 120) { out.push(cur); m++; if (m > 12) { m = 1; y++; } cur = y + '-' + pad(m); }
  return out;
}

/** Horizontal bars. rows: [label, value, note?]. Labels/notes are escaped here. */
function hbars(rows, fmt = v => `<span class="num">${fmtN(v)}</span>`, msg = 'لا توجد بيانات بعد.') {
  rows = rows.filter(r => r[1] > 0);
  if (!rows.length) return empty(msg);
  const max = Math.max(...rows.map(r => r[1]));
  return rows.map(([l, v, s]) => `<div class="hb-row"><div class="hb-top"><span class="hb-l">${esc(l)}${s ? ` <span class="muted small">${esc(s)}</span>` : ''}</span><span class="hb-v">${fmt(v)}</span></div><div class="bar-track"><div class="bar-fill" style="width:${(v / max * 100).toFixed(1)}%"></div></div></div>`).join('');
}
function donut(obj, msg) {
  let e = Object.entries(obj).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
  if (!e.length) return empty(msg);
  if (e.length > 6) { const rest = e.slice(5).reduce((s, x) => s + x[1], 0); e = [...e.slice(0, 5), ['أخرى', rest]]; }
  const total = e.reduce((s, x) => s + x[1], 0);
  let acc = 0;
  const segs = e.map(([, v], i) => {
    const p = v / total * 100;
    const s = `<circle r="15.915" cx="21" cy="21" fill="none" stroke-width="7" style="stroke:${CC[i]}" stroke-dasharray="${p.toFixed(2)} ${(100 - p).toFixed(2)}" stroke-dashoffset="${(-acc).toFixed(2)}"/>`;
    acc += p; return s;
  }).join('');
  return `<div class="donut-wrap"><svg viewBox="0 0 42 42" aria-hidden="true"><circle r="15.915" cx="21" cy="21" fill="none" stroke-width="7" style="stroke:var(--surface2)"/>${segs}</svg>
    <div class="legend">${e.map(([k, v], i) => `<span><span><i style="background:${CC[i]}"></i>${esc(k)}</span><span><span class="num">${(v / total * 100).toFixed(0)}%</span> <span class="muted">${money(v)}</span></span></span>`).join('')}</div></div>`;
}
function colChart(months) {
  const data = months.map(m => { const r = monthStats(m); return { m, s: r.sales, n: r.net }; });
  if (!data.some(d => d.s || d.n)) return empty('لا توجد مبيعات في هذه الفترة.');
  // Drawn at the panel's real width so text stays at its true size on every screen.
  const main = document.getElementById('main');
  const W = Math.round(Math.max(300, Math.min(1000, (main ? main.clientWidth : 420) - 70))), H = 240, pl = 4, pr = 4, pt = 18, pb = 26, ch = H - pt - pb;
  const max = Math.max(1, ...data.map(d => Math.max(d.s, d.n))), min = Math.min(0, ...data.map(d => d.n)), rg = max - min || 1;
  const y = v => pt + (max - v) / rg * ch, bw = (W - pl - pr) / data.length, step = Math.ceil(data.length / 8);
  let g = `<line x1="${pl}" x2="${W - pr}" y1="${y(0)}" y2="${y(0)}" style="stroke:var(--line)"/>`;
  data.forEach((d, i) => {
    const x = pl + i * bw + bw * .18, w = bw * .64, h = Math.max(0, y(0) - y(d.s));
    g += `<rect x="${x.toFixed(1)}" y="${y(d.s).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="3" style="fill:var(--c1);opacity:.85"><title>${shortMonth(d.m)}: ${fmtN(d.s)}</title></rect>`;
    if ((data.length <= 8 || bw > 46) && d.s > 0) g += `<text x="${(x + w / 2).toFixed(1)}" y="${(y(d.s) - 5).toFixed(1)}" text-anchor="middle" class="cv">${compact(d.s)}</text>`;
    if (i % step === 0) g += `<text x="${(x + w / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle" class="cl">${shortMonth(d.m)}</text>`;
  });
  const px = i => (pl + i * bw + bw / 2).toFixed(1);
  g += `<polyline points="${data.map((d, i) => px(i) + ',' + y(d.n).toFixed(1)).join(' ')}" fill="none" style="stroke:var(--c3)" stroke-width="2.5" stroke-linejoin="round"/>`
    + data.map((d, i) => `<circle cx="${px(i)}" cy="${y(d.n).toFixed(1)}" r="3.5" style="fill:var(--c3)"><title>صافي ${shortMonth(d.m)}: ${fmtN(d.n)}</title></circle>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" class="colchart" role="img" aria-label="المبيعات وصافي الربح شهرياً">${g}</svg>
    <div class="legend"><span><i style="background:var(--c1)"></i>المبيعات</span><span><i style="background:var(--c3)"></i>صافي الربح</span></div>`;
}

export function vAnalysis() {
  const months = UI.aper === 'all' ? allMonths() : lastMonths(+UI.aper), mset = new Set(months);
  let sales = 0, cogs = 0, collected = 0, inv = 0, expTotal = 0, direct = 0;
  const cen = {}, gov = {}, prod = {}, exp = {}, pts = {}, chan = {}, active = new Set();
  S.txns.forEach(t => {
    if (!mset.has(ym(t.date))) return;
    const f = fx(t), tot = num(t.total) * f;   // amounts in the main currency
    if (t.type === 'sale') {
      sales += tot; inv++; collected += num(t.paid) * f;
      const pk = t.ptype === 'w' ? 'جملة' : 'مفرق'; pts[pk] = (pts[pk] || 0) + tot;
      const ck = custKey(t); if (ck) cen[ck] = (cen[ck] || 0) + tot;
      const ac = t.centerId || t.forCenterId; if (ac) active.add(ac);
      const ch = t.engId ? 'عبر المهندسين' : t.centerId ? 'مباشر للمراكز' : 'عملاء آخرون'; chan[ch] = (chan[ch] || 0) + tot;
      const g = saleGov(t); gov[g] = (gov[g] || 0) + tot;
      (t.items || []).forEach(it => {
        const c = num(it.qty) * num(it.cost); cogs += c;
        const p = prod[it.pid] || (prod[it.pid] = { rev: 0, cost: 0, qty: 0 });
        p.rev += num(it.qty) * num(it.price) * f; p.cost += c; p.qty += num(it.qty);
      });
    } else if (t.type === 'receipt') collected += tot;
    else if (t.type === 'refund') sales -= tot;
    else if (t.type === 'purchase' && !(t.items || []).length) direct += tot;
    else if (t.type === 'expense') { const k = t.category || 'أخرى'; exp[k] = (exp[k] || 0) + tot; expTotal += tot; }
  });
  const nC = S.centers.length;
  const devCount = {}, devCen = {};
  S.centers.forEach(c => (c.devices || []).forEach(d => { devCount[d] = (devCount[d] || 0) + dq(c, d); devCen[d] = (devCen[d] || 0) + 1; }));
  const totalMachines = Object.values(devCount).reduce((a, b) => a + b, 0);
  const devRows = Object.entries(devCount).sort((a, b) => b[1] - a[1]).map(([d, n]) => [d, n, `في ${devCen[d]} مركز`]);
  const inGov = S.centers.filter(c => c.gov === UI.agov), gd = {}, gdc = {};
  inGov.forEach(c => (c.devices || []).forEach(d => { gd[d] = (gd[d] || 0) + dq(c, d); gdc[d] = (gdc[d] || 0) + 1; }));
  const govDevRows = Object.entries(gd).sort((a, b) => b[1] - a[1]).map(([d, n]) => [d, n, `في ${gdc[d]} مركز`]);
  const devList = [...new Set([...Object.keys(devCount), ...L('devices')])];
  const adev = UI.adev && devList.includes(UI.adev) ? UI.adev : (devRows[0]?.[0] || devList[0] || '');
  const dg = {};
  S.centers.forEach(c => { if ((c.devices || []).includes(adev)) { const g = c.gov || 'غير محدد'; dg[g] = (dg[g] || 0) + dq(c, adev); } });
  const devGovRows = Object.entries(dg).sort((a, b) => b[1] - a[1]);
  const cg = {};
  S.centers.forEach(c => { const g = c.gov || 'غير محدد'; cg[g] = (cg[g] || 0) + 1; });
  const cgRows = Object.entries(cg).sort((a, b) => b[1] - a[1]).map(([g, n]) => [g, n, `${Math.round(n / nC * 100)}%`]);
  const topCen = Object.entries(cen).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id, v]) => [custName(id), v]);
  const topProd = Object.entries(prod).map(([id, p]) => [prodName(id), p.rev - p.cost, `هامش ${p.rev > 0 ? Math.round((p.rev - p.cost) / p.rev * 100) : 0}% | مباع ${fmtN(p.qty)}`]).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const last = {};
  S.txns.forEach(t => { const k = t.centerId || t.forCenterId; if (t.type === 'sale' && k && (!last[k] || t.date > last[k])) last[k] = t.date; });
  const cutS = daysFromToday(-DORMANT_DAYS);
  const dormant = S.centers.filter(c => last[c.id] && last[c.id] < cutS).sort((a, b) => last[a.id].localeCompare(last[b.id])).slice(0, 8);
  const never = S.centers.filter(c => !last[c.id]);
  const debt = derive().debt;
  const debtRows = Object.entries(debt).filter(x => x[1] > 0.0001).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id, v]) => [custName(id), v, last[id] ? 'آخر شراء ' + last[id] : '']);
  const m$ = v => money(v);
  const perOpts = [['3', 'آخر 3 أشهر'], ['6', 'آخر 6 أشهر'], ['12', 'آخر 12 شهراً'], ['all', 'كل الفترة']];
  return `<div class="page-head"><h1>تحليل البيانات</h1><select id="aper" style="width:auto" aria-label="الفترة">${perOpts.map(([v, l]) => `<option value="${v}" ${UI.aper === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
  <div class="stats">
    <div class="stat"><div class="l">المراكز النشطة في الفترة</div><div class="v"><span class="num">${active.size}</span> <span class="muted small">من ${nC}</span></div></div>
    <div class="stat"><div class="l">عدد الفواتير</div><div class="v"><span class="num">${inv}</span></div></div>
    <div class="stat"><div class="l">متوسط الفاتورة</div><div class="v">${money(inv ? sales / inv : 0)}</div></div>
    <div class="stat"><div class="l">هامش الربح الإجمالي</div><div class="v"><span class="num">${sales ? Math.round((sales - cogs - direct) / sales * 100) : 0}%</span></div></div>
    <div class="stat"><div class="l">نسبة التحصيل</div><div class="v"><span class="num">${sales ? Math.min(100, Math.round(collected / sales * 100)) : 0}%</span></div></div>
  </div>
  <div class="an-grid">
    <div class="panel wide"><h2>المبيعات وصافي الربح شهرياً</h2><div class="sub">إجمالي الفترة: ${money(sales)}</div>${colChart(months)}</div>
    <div class="panel"><h2>عدد كل جهاز</h2><div class="sub">إجمالي ${totalMachines} جهازاً في ${nC} مركز، مع عدد المراكز التي تملك كل نوع</div>${hbars(devRows, undefined, 'أضف أجهزة إلى بيانات المراكز لتظهر هنا.')}</div>
    <div class="panel"><h2>الأجهزة في محافظة</h2><select id="agov" aria-label="المحافظة">${GOVS.map(g => `<option ${UI.agov === g ? 'selected' : ''}>${g}</option>`).join('')}</select><div class="sub">${inGov.length} مركز في ${esc(UI.agov)}</div>${hbars(govDevRows, undefined, 'لا توجد أجهزة مسجلة في هذه المحافظة.')}</div>
    <div class="panel"><h2>أين ينتشر جهاز معيّن</h2><select id="adev" aria-label="الجهاز">${devList.map(d => `<option ${d === adev ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select><div class="sub">عدد أجهزة هذا النوع في كل محافظة</div>${hbars(devGovRows, undefined, 'لا يوجد مركز يملك هذا الجهاز.')}</div>
    <div class="panel"><h2>المراكز حسب المحافظة</h2><div class="sub">توزع قاعدة عملائك</div>${hbars(cgRows, undefined, 'لم تُضف مراكز بعد.')}</div>
    <div class="panel"><h2>المبيعات حسب المحافظة</h2><div class="sub">حصة كل محافظة من مبيعات الفترة</div>${donut(gov, 'لا مبيعات في هذه الفترة.')}</div>
    <div class="panel"><h2>جملة ومفرق</h2><div class="sub">توزع مبيعات الفترة حسب نوع السعر</div>${donut(pts, 'لا مبيعات في هذه الفترة.')}</div>
    <div class="panel"><h2>مباشر أم عبر المهندسين</h2><div class="sub">كم من مبيعاتك تذهب للمراكز مباشرة، وكم عبر المهندسين</div>${donut(chan, 'لا مبيعات في هذه الفترة.')}</div>
    <div class="panel"><h2>أفضل العملاء شراءً</h2><div class="sub">مراكز ومهندسون، حسب قيمة المشتريات في الفترة</div>${hbars(topCen, m$, 'لا مبيعات في هذه الفترة.')}</div>
    <div class="panel"><h2>أكثر المواد ربحاً</h2><div class="sub">الربح = سعر البيع − التكلفة، للفترة</div>${hbars(topProd, m$, 'لا مبيعات في هذه الفترة.')}</div>
    <div class="panel"><h2>مراكز تحتاج متابعة</h2><div class="sub">اشترت سابقاً ولم تشترِ منذ أكثر من ${DORMANT_DAYS} يوماً</div>
      <div class="list">${dormant.length ? dormant.map(c => `<button class="row" data-act="center-view" data-id="${esc(c.id)}"><div class="main"><div class="t">${esc(c.name)}</div><div class="s">${esc(c.gov || '')} | آخر شراء <span class="num">${esc(last[c.id])}</span></div></div></button>`).join('') : empty('لا توجد مراكز متوقفة.')}</div>
      ${never.length ? `<p class="small muted" style="margin:10px 0 0">${never.length} مركز لم يشترِ منك أبداً: ${esc(never.slice(0, 5).map(c => c.name).join('، '))}${never.length > 5 ? '…' : ''}</p>` : ''}</div>
    <div class="panel"><h2>أعلى الديون</h2><div class="sub">المبالغ المتبقية على العملاء حتى اليوم</div>${hbars(debtRows, m$, 'لا توجد ديون مستحقة.')}</div>
    <div class="panel"><h2>توزع المصاريف</h2><div class="sub">إجمالي الفترة: ${money(expTotal)}</div>${donut(exp, 'لا مصاريف في هذه الفترة.')}</div>
  </div>`;
}
