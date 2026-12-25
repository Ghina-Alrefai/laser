# Pro Laser Medical – Business Manager

Context for Claude Code. The owner sells medical consumables (laser gel, protective covers for laser handpieces, needles, sterilisation supplies…) to beauty/laser centers in Syria, sometimes through engineers who resell to centers. He is not a developer: explain changes in plain Arabic, keep the UI in Arabic (RTL).

## Current state (v2.0.0)
- Static app, no build step: `index.html` (shell) + `css/app.css` + ES modules in `js/`. Must be served over HTTP with `.js` as `text/javascript` (VS Code Live Server or `npx serve .`), never `file://`.
- Storage back-ends (`js/store.js`), same API (`put`, `putMany`, `remove`, `saveSettings`, `setList`, `importData`):
  - **db**: inside claude.ai (`window.claude.use('db')`), private per user at `data/users/<uid>/app` (settings doc) + one collection per kind. Published preview: artifact `2a9704d1-5df3-4a7c-a252-9b03537b0c56` (capabilities db, user, downloads, ui). The original v1 artifact `5211f094-...` is left untouched.
  - **local**: localStorage key `beauty-supplies-v1`; first run loads `data/seed.json`. `data/seed.json` is NOT published to the artifact (real customer phone numbers); there the empty-account card lets the owner pick the file.
- Browser `confirm/prompt/print` and `<a download>` are blocked inside claude.ai: use `ask()` and `saveFile()` from `js/ui.js`; the report downloads as HTML when embedded.
- `sw.js` + `manifest.webmanifest`: installable, works offline (network-first). Registered only outside claude.ai. Bump `CACHE` in `sw.js` and `APP_VERSION` in `js/core.js` on each release.
- Excel (SheetJS 0.18.5): `vendor/xlsx.full.min.js` loaded on first use, falls back to cdnjs. The vendor file contains NUL bytes, so the artifact host refuses it: don't publish it there.
- Hosting: Cloudflare Pages, project `pro-laser-medical`, account `61560d3ad95bcc105dbc80c0c0828c87`. `npm run deploy` = `scripts/build.mjs` (copies only the app into `deploy/`, refuses data/, archive/, phone numbers; stamps the SW cache name) + `wrangler pages deploy`. `_headers` sets CSP (script-src self + cdnjs), nosniff, frame-ancestors none, and caching (js/css/html no-cache, vendor immutable). The web font is injected by `loadFont()` in main.js so a dead connection to Google never blocks first paint.
- Old single-file version kept in `archive/index-v1.html`. `dist/` and `ghazwan-dist.zip` are an unrelated older website: leave them alone.

## Data model (all records have `id`, `created`)
- `settings` (single doc): `biz`, `cur` (currency symbol), `cur2` + `rate` (display-only second currency: 1 cur = rate cur2), `lists: {devices, prodCats, expCats, units}` - user-editable dropdown lists (fallback to defaults in code via `L(key)`).
- `centers`: `name, contact, phone, gov` (one of 14 Syrian governorates), `area, address, devices[]`, `devQty{device: n}` (only stored when n>1), `notes`.
- `engineers`: `name, phone, gov, area, notes`.
- `products`: `name, category, unit, cost` (weighted average, updated on each new purchase), `wprice` (wholesale), `price` (retail), `openQty`, `minQty`, optional `expiry` (YYYY-MM-DD, nearest expiry; alert 60 days ahead).
- `partners`: `name, phone`.
- `capital`: `partnerId, type ('in'|'out'), amount, date, note`. Partner share = net capital / total net capital.
- `txns`: `type` in `sale | purchase | expense | income | receipt | payment`, `date, total, note`.
  - sale: `items[{pid, qty, price, cost}]` (cost frozen at sale time), `ptype ('w'|'r')`, `discount, paid`, buyer is either `centerId` or `engId` (+ optional `forCenterId` = end center). Unpaid part = debt on the buyer.
  - purchase: `items`, `supplier`, `paid` (missing on old records = paid in full). Unpaid part = debt to the supplier (keyed by supplier name).
  - payment: `supplier` - cash paid to a supplier, reduces supplier debt. Not part of P&L.
  - expense: `category`. income: `desc`. receipt: `centerId` or `engId`.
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
2. Move storage to **Firebase (Firestore + Auth + Hosting)** with offline persistence – internet/electricity in Syria is unreliable. Replace `put/remove/init` with Firestore calls; data shape already matches collections. Add roles: admin / partner / sales rep (rep can't see profits or capital).
3. Full dual-currency bookkeeping (each invoice recorded in SYP or USD), per-batch expiry dates.

## Rules
- Keep everything Arabic/RTL, numbers LTR (`.num` class).
- Never store derived values; compute them.
- Test in a browser via a local server after changes (`npx serve .` or VS Code Live Server). Python `http.server` on Windows serves `.js` as text/plain, which breaks ES modules.
- Escape every stored value with `esc()` before it joins HTML.
