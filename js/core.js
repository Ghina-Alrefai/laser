/* Core: constants, shared state and small helpers. No DOM rendering here. */

export const APP_VERSION = '2.2.0';

export const GOVS = ['دمشق', 'ريف دمشق', 'حلب', 'حمص', 'حماة', 'اللاذقية', 'طرطوس', 'إدلب', 'درعا', 'السويداء', 'القنيطرة', 'دير الزور', 'الرقة', 'الحسكة'];
const DEVICES = ['ليزر دايود', 'ليزر ألكسندرايت', 'ليزر إن دي ياغ', 'IPL', 'فراكشنال CO2', 'هيدرافيشيال', 'ديرمابن / مايكرونيدلنغ', 'RF ترددات راديوية', 'HIFU', 'كرايو / نحت الجسم', 'كافيتيشن', 'بلازما', 'ميزوثيرابي', 'تقشير كربوني'];
const EXP_CATS = ['إيجار', 'رواتب وأجور', 'نقل وشحن', 'تغليف ومستلزمات', 'تصنيع', 'عمولات ورسوم', 'اتصالات وإنترنت', 'كهرباء ومحروقات', 'تسويق وضيافة', 'صيانة', 'جمارك ورسوم', 'أخرى'];
const PROD_CATS = ['جل ومواد ليزر', 'إبر وفلر', 'مستهلكات تعقيم', 'كريمات ومستحضرات', 'رؤوس وقطع غيار أجهزة', 'أدوات استخدام واحد', 'أخرى'];
const UNITS = ['قطعة', 'علبة', 'كرتونة', 'عبوة', 'ليتر', 'غرام'];
export const DEFAULT_LISTS = { devices: DEVICES, prodCats: PROD_CATS, expCats: EXP_CATS, units: UNITS };
export const LIST_META = [
  ['prodCats', 'أصناف المواد', 'صنف جديد'],
  ['devices', 'أنواع الأجهزة', 'جهاز جديد'],
  ['expCats', 'بنود المصاريف', 'بند جديد'],
  ['units', 'وحدات القياس', 'وحدة جديدة']
];
export const CURRENCIES = ['$', 'ل.س', '€', 'TRY'];

/** Collections stored one document per record. */
export const KINDS = ['centers', 'engineers', 'products', 'partners', 'capital', 'txns'];

export const TYPE_LABEL = { sale: 'بيع', purchase: 'شراء', expense: 'مصروف', income: 'وارد', receipt: 'تحصيل', payment: 'سداد مورد', refund: 'مرتجع', exchange: 'تصريف عملة', dist: 'توزيع أرباح' };
/** Days before a product's expiry date when it starts showing as "expiring soon". */
export const EXPIRY_WARN_DAYS = 60;
/** A center that bought before but not for this many days is listed as needing follow-up. */
export const DORMANT_DAYS = 60;

export const VIEWS = [
  ['home', 'الرئيسية', '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>'],
  ['centers', 'المراكز', '<path d="M4 21V7l8-4 8 4v14"/><path d="M9 21v-5h6v5M9 10h.01M15 10h.01"/>'],
  ['stock', 'المخزون', '<path d="M3 7l9-4 9 4-9 4z"/><path d="M3 7v10l9 4 9-4V7M12 11v10"/>'],
  ['moves', 'الحركات', '<path d="M7 4v16M7 20l-3-3M7 20l3-3M17 20V4M17 4l-3 3M17 4l3 3"/>'],
  ['engineers', 'المهندسون', '<path d="M3 18h18M5 18v-2.5a7 7 0 0 1 14 0V18"/><path d="M10 9V5.5h4V9"/>'],
  ['partners', 'الشركاء', '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c1.8.8 3 2.6 3.5 5.2"/>'],
  ['analysis', 'التحليل', '<path d="M21 12A9 9 0 1 1 12 3v9z"/><path d="M15.5 3.7A9 9 0 0 1 20.3 8.5H15.5z"/>'],
  ['reports', 'التقارير', '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'],
  ['prefs', 'الإعدادات', '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>']
];

/* ---------- state ---------- */
/** All persisted data lives in S. Stock, cash and debts are never stored: see calc.js. */
export const S = {
  centers: [], engineers: [], products: [], partners: [], capital: [], txns: [],
  settings: { biz: '', cur: '$', cur2: 'ل.س', rate: 0 },
  mode: 'pending',      // 'pending' | 'db' (claude.ai artifact database) | 'local' (this browser)
  ready: false,
  loadErr: false,
  remoteEmpty: false    // no data stored yet (db: confirmed by the server, not cache; local: nothing saved and no seed file)
};
/** View state only; never persisted. */
export const UI = { view: 'home', q: '', gov: '', mtype: '', mmonth: '', mq: '', mcur: '', rmonth: '', agov: 'دمشق', adev: '', aper: '12', lastPtype: 'w', lastCur: '' };

/* ---------- helpers ---------- */
export const $ = s => document.querySelector(s);
export const $$ = s => [...document.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** Parses user input, accepting Arabic-Indic digits and thousands separators. */
export const num = v => {
  const s = String(v ?? '')
    .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
    .replace(/٫/g, '.').replace(/[,٬\s]/g, '');
  const n = parseFloat(s);
  return isFinite(n) ? n : 0;
};
export const round2 = n => Math.round(n * 100) / 100;
export const fmtN = n => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
export const money = (n, cur = S.settings.cur) => `<span class="num">${fmtN(n)}</span> ${esc(cur || '')}`;

/* ---------- currencies ----------
 * The business keeps two cash boxes: the main currency (settings.cur, e.g. $) and a second one (settings.cur2, e.g. ل.س).
 * A transaction or capital move may be in either; one in the second currency carries `rate` = units of cur2 per 1 cur
 * on its day. Cash boxes are kept in their own currency; profit, debts and reports are in the main currency,
 * converting each record at its own rate. */
export const mainCur = () => S.settings.cur || '$';
export const secondCur = () => (S.settings.cur2 && S.settings.cur2 !== mainCur() ? S.settings.cur2 : '');
/** Currency of a record (older records have none: main currency). */
export const curOf = r => (r && r.cur) || mainCur();
export const isSecond = r => curOf(r) !== mainCur();
/** Exchange rate of a record in the second currency (falls back to the current rate in settings). */
export const rateOf = r => num(r && r.rate) || num(S.settings.rate) || 0;
/** Multiplier from the record's currency to the main currency. */
export const fx = r => { if (!isSecond(r)) return 1; const k = rateOf(r); return k > 0 ? 1 / k : 0; };
/** Equivalent in the secondary currency, when an exchange rate is set. */
export const money2 = n => {
  const r = num(S.settings.rate), c2 = S.settings.cur2;
  if (!(r > 0) || !c2 || c2 === S.settings.cur) return '';
  return `<span class="num">${fmtN(Math.round(n * r))}</span> ${esc(c2)}`;
};
export const pad = n => String(n).padStart(2, '0');
export const dateStr = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
export const today = () => dateStr(new Date());
export const daysFromToday = n => { const d = new Date(); d.setDate(d.getDate() + n); return dateStr(d); };
export const thisMonth = () => today().slice(0, 7);
export const ym = d => String(d || '').slice(0, 7);
export const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const clone = o => JSON.parse(JSON.stringify(o));
export const sleep = ms => new Promise(r => setTimeout(r, ms));
const MONTHS = ['كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول'];
export const monthName = m => { const [y, mm] = String(m).split('-'); return (MONTHS[+mm - 1] || '') + ' ' + y; };
export const shortMonth = m => (+m.slice(5, 7)) + '/' + m.slice(2, 4);
export const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ar');
/** Arabic-aware search: ignores case, hamza/ta-marbuta/alef-maqsura variants and tashkeel. */
export const norm = s => String(s ?? '').toLowerCase()
  .replace(/[ً-ْـ]/g, '')
  .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();
export const matches = (q, ...fields) => { const n = norm(q); return !n || norm(fields.join(' ')).includes(n); };

/* ---------- lookups ---------- */
export const L = k => (S.settings.lists && Array.isArray(S.settings.lists[k])) ? S.settings.lists[k] : DEFAULT_LISTS[k];
export const byId = (kind, id) => S[kind].find(r => r.id === id);
export const centerName = id => byId('centers', id)?.name || 'مركز محذوف';
export const engName = id => byId('engineers', id)?.name || 'مهندس محذوف';
/** Name for a customer key: a center or engineer id, or '~name' for a customer typed by name. */
export const custName = id => String(id).startsWith('~') ? String(id).slice(1) : byId('centers', id)?.name || (byId('engineers', id) ? byId('engineers', id).name + ' (مهندس)' : 'عميل محذوف');
export const prodName = id => byId('products', id)?.name || 'مادة محذوفة';
export const saleGov = t => byId('centers', t.forCenterId || t.centerId)?.gov || byId('engineers', t.engId)?.gov || 'غير محدد';
/** Number of machines of one device type in a center (devQty only stores counts above 1). */
export const dq = (c, d) => Math.max(1, Math.round(Number(c && c.devQty && c.devQty[d]) || 1));
export const devLabel = (c, d) => { const q = dq(c, d); return q > 1 ? d + ' ×' + q : d; };
/** Normalises a Syrian phone number to international digits for wa.me / tel links. */
export const intlPhone = p => {
  let d = String(p || '').replace(/[٠-٩]/g, x => '٠١٢٣٤٥٦٧٨٩'.indexOf(x)).replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('00')) d = d.slice(2);
  else if (d.startsWith('0')) d = '963' + d.slice(1);
  else if (d.length === 9 && d.startsWith('9')) d = '963' + d;
  return d;
};
