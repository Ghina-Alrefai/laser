# Pro Laser Medical – Business Manager

Context for Claude Code. The owner sells medical consumables (laser gel, protective covers for laser handpieces, needles, sterilisation supplies…) to beauty/laser centers in Syria, sometimes through engineers who resell to centers. He is not a developer: explain changes in plain Arabic, keep the UI in Arabic (RTL).

## Current state (v2.2.0)
- Static app, no build step: `index.html` (shell) + `css/app.css` + ES modules in `js/`. Must be served over HTTP with `.js` as `text/javascript` (VS Code Live Server or `npx serve .`), never `file://`.
- Storage back-ends (`js/store.js`), same API (`put`, `putMany`, `remove`, `saveSettings`, `setList`, `importData`):
  - **cloud** (the hosted site): Cloudflare D1 through Pages Functions, `js/cloud.js`. Chosen when `/api/me` answers JSON. Offline first: full copy + upload queue in localStorage `plm-cloud-v1`; uploads within ~1 s of a change, pulls every 60 s / on focus / on `online`; last write wins (server clock). One shared data set for the business (owner + one partner, no roles). Sign-out deletes the local copy.
  - **db**: inside claude.ai (`window.claude.use('db')`), private per user at `data/users/<uid>/app` (settings doc) + one collection per kind. Published preview: artifact `2a9704d1-5df3-4a7c-a252-9b03537b0c56` (capabilities db, user, downloads, ui). The original v1 artifact `5211f094-...` is left untouched.
  - **local**: localStorage key `beauty-supplies-v1`; first run loads `data/seed.json`. `data/seed.json` is NOT published to the artifact (real customer phone numbers); there the empty-account card lets the owner pick the file.
- Browser `confirm/prompt/print` and `<a download>` are blocked inside claude.ai: use `ask()` and `saveFile()` from `js/ui.js`; the report downloads as HTML when embedded.
- `sw.js` + `manifest.webmanifest`: installable, works offline (network-first). Never caches `/api/`. Registered only outside claude.ai. Bump `CACHE` in `sw.js` and `APP_VERSION` in `js/core.js` on each release.
- Excel (SheetJS 0.18.5): `vendor/xlsx.full.min.js` loaded on first use, falls back to cdnjs. The vendor file contains NUL bytes, so the artifact host refuses it: don't publish it there.
- Server (`functions/api/`, helpers in `server/lib.js`, schema `db/schema.sql`, binding `DB` in `wrangler.toml`): D1 database `pro-laser-db` (id `8307c78a-3094-454b-b5b0-cfaaa36be681`, EEUR). Table `records(kind, id, data JSON, updated, deleted, by)` holds every record (settings = kind `settings`, id `app`); deletes are tombstones. `GET/POST /api/sync` (paged by updated/kind/id cursor, max 200 changes per POST), `/api/login` (PBKDF2-SHA256 100k, 5 failures per name or 20 per IP = 15 min lock), `/api/logout`, `/api/me`. Session: random token in an HttpOnly SameSite=Strict cookie `plm_s`, only its SHA-256 stored, 90 days sliding. Writes need header `x-plm: 1` and same Origin. Users: `npm run add-user` (prompts; also changes a password and signs that user out everywhere). Local test: `npm run db:init:local`, `npm run add-user:local`, `npm run preview` (http://127.0.0.1:8788).
- Hosting: Cloudflare Pages, project `pro-laser-medical` (https://pro-laser-medical.pages.dev), account `61560d3ad95bcc105dbc80c0c0828c87`. wrangler is a devDependency. `npm run deploy` = `scripts/build.mjs` (copies only the app into `deploy/`, refuses data/, archive/, phone numbers; stamps the SW cache name) + `wrangler pages deploy`. `_headers` sets CSP (script-src self + cdnjs), nosniff, frame-ancestors none, and caching (js/css/html no-cache, vendor immutable). The web font is injected by `loadFont()` in main.js so a dead connection to Google never blocks first paint.
- Old single-file version kept in `archive/index-v1.html`. `dist/` and `ghazwan-dist.zip` are an unrelated older website: leave them alone.

## Data model (all records have `id`, `created`)
- `settings` (single doc): `biz`, `cur` (main currency, `$`), `cur2` (second currency, `ل.س` = new Syrian pound) + `rate` (current rate, 1 cur = rate cur2; pre-fills forms, updated by the newest exchange), `lists: {devices, prodCats, expCats, units}` - user-editable dropdown lists (fallback to defaults in code via `L(key)`).
- **Two cash boxes** (matches the owners' Excel cash journals "يومية $دولار" / "يومية سوري"): every txn and capital record has `cur` (missing = main) and, when in cur2, `rate` of its day. Boxes are kept per currency (`derive().cashBy`, `cashEffect(t)` / `capEffect(c)` in calc.js); profit, debts, stock value, partner capital and analysis are in the main currency, converting each record with `fx(r)` (core.js). Moves page has a per-box journal with running balance (`UI.mcur`).
- `centers`: `name, contact, phone, gov` (one of 14 Syrian governorates), `area, address, devices[]`, `devQty{device: n}` (only stored when n>1), `notes`.
- `engineers`: `name, phone, gov, area, notes`.
- `products`: `name, category, unit, cost` (weighted average, updated on each new purchase), `wprice` (wholesale), `price` (retail), `openQty`, `minQty`, optional `expiry` (YYYY-MM-DD, nearest expiry; alert 60 days ahead).
- `partners`: `name, phone`.
- `capital`: `partnerId, type ('in'|'out'), amount, date, note`. Capital ownership = net capital / total net capital, but **profit is split equally between partners** whatever each paid in (owners' agreement; distributions happen periodically outside the app, don't model them). `partnerTotals()` gives `share` (capital) and `profit` (1/n).
- `txns`: `type` in `sale | purchase | expense | income | receipt | payment`, `date, total, note`.
  - sale: `items[{pid, qty, price, cost}]` (cost frozen at sale time, main currency; item `price` in the sale's currency) or **no items = amount only** (as in the cash journal), `ptype ('w'|'r')`, `discount, paid`, buyer is `centerId`, `engId` (+ optional `forCenterId` = end center) or `buyerName` (free text; customer key `~name`). Unpaid part = debt on the buyer.
  - purchase: `items`, `supplier`, `paid` (missing on old records = paid in full). Unpaid part = debt to the supplier (keyed by supplier name). A purchase with **no items** is a direct cost of its month (`monthStats().direct`), not stock.
  - payment: `supplier` - cash paid to a supplier, reduces supplier debt. Not part of P&L.
  - expense: `category`. income: `desc`. receipt: `centerId` / `engId` / `buyerName`.
  - refund (مرتجع): money paid back to a customer (buyer fields like a sale); reduces sales and cash.
  - exchange (تصريف عملة): `cur` + `total` paid out of one box, `toCur` + `toTotal` received in the other. Cash only, not P&L.
  - dist (توزيع أرباح): profit paid out, optional `partnerId` (empty = all partners equally). Cash only: not an expense, does not reduce capital.
- The two-box model was built to match the owners' cash journal `يومية صندوق.xlsx`. Its data was imported once to verify the model (box balances matched to the row), then **removed at the owner's request** (2026-12-26): the live database starts with the centers only, rate 0. Don't re-import it unless asked. The Excel file holds business figures: `*.xlsx` is git-ignored.
- Stock, cash, customer debts and supplier debts are **derived** (`derive()` in `js/calc.js`, memoised, invalidated by `changed()`), never stored. Monthly P&L in `monthStats(month)`.

## Code map (`js/`)
- `core.js` constants, state `S`/`UI`, helpers (`esc`, `num` accepts Arabic digits, `money`, `money2`, `norm`/`matches` for Arabic search, `intlPhone`).
- `store.js` storage + `onChange`/`changed()` (render once per frame). `calc.js` derived numbers.
- `ui.js` toast, main dialog (`openDlg`, `openView`), in-page `ask()`, `saveFile()`, `copyText()`.
- `views.js` pages (`vHome, vCenters, vEngineers, vStock` incl. supplier accounts, `vMoves, vPartners, vReports, vPrefs`); `analysis.js` `vAnalysis` + charts.
- `forms.js` center/engineer/product/partner/capital forms + buyer picker; `txform.js` transaction forms, invoice text (copy / WhatsApp link).
- `excel.js` import (preview, de-dupe: centers by phone or name+gov, products by name) / export / template.
- `main.js` render, hash routing (`#home`, `#centers`...), the `ACTIONS` table for `data-act`, `data-go` navigation.

## Brand
Navy `#0C172D`, silver `#C8CBD4`, snow `#E2EAF5`; thin horizontal rules before headings; logo in `assets/logo.png` (also inlined as base64 in the CSS `.logo` class). Light + dark themes via CSS variables on `:root`.

## Likely next steps (ask the owner before starting)
1. Done in v2: module split, Excel import/export, supplier debts, product expiry (per product, not per batch), display-only second currency.
2. Done in v2.1: shared online database on Cloudflare D1 with offline sync and sign-in (owner chose Cloudflare over Firebase; no roles needed for now). If roles are wanted later (sales rep who can't see profits/capital), the server must strip `cost` and capital from what it sends: hiding it in the UI is not enough.
3. Done in v2.2: each record in $ or ل.س with two cash boxes. Still open: per-batch expiry dates; customer statements; invoice numbers; cost correction when a purchase with items is edited or deleted.

## Rules
- Keep everything Arabic/RTL, numbers LTR (`.num` class).
- Never store derived values; compute them.
- Test in a browser via a local server after changes (`npx serve .` or VS Code Live Server). Python `http.server` on Windows serves `.js` as text/plain, which breaks ES modules.
- Escape every stored value with `esc()` before it joins HTML.
