# AGENTS.md: ShopLedger

## Stack
- Node.js (22+) with Express 4 and body-parser; plain CommonJS (`var`, `require`), no build step.
- Single-page UI in `public/` (index.html, js/app.js, css/style.css) calling `/api/*`.
- Storage: one JSON file, `data/db.json`, read and written only by `lib/store.js`.
- No test framework dependency; tests use built-in `node:test` and `node:assert`.

## Module map
- `server.js`: Express app; mounts the routers under `/api`; serves `GET /orders/:id/invoice`.
- `config.js`: port, admin key, shop details, GST slabs (`tax.hsnSlabs`, `tax.defaultRate`), coupons.
- `routes/products.js`: `GET /api/products`, `GET /api/coupons`.
- `routes/orders.js`: list/get orders, `POST /api/orders` (place order), `POST /api/orders/:id/cancel`.
- `routes/customers.js`: `GET /api/customers`, `POST /api/customers/:id/settle`.
- `routes/reports.js`: dashboard, GST reconciliation, pricing preview, admin export.
- `lib/store.js`: read/write `data/db.json`, append audit log entries.
- `lib/dates.js`: DD/MM/YYYY helpers (`today`, `normalizeDateKey`, `getFiscalYear`).
- `lib/coupons.js`: coupon lookup, `validate`, `calculateDiscount` (honours `maxDiscount`, `minOrder`).
- `lib/tax.js`: `getRateForItem` (line `gstRate`, else HSN slab, else default), CGST/SGST split.
- `lib/pricing.js`: checkout maths, `subtotal` and `computeTotals` (discount first, then per-line GST).
- `lib/inventory.js`: stock lookup, `check`, `reserve`, `release`, `summarize`.
- `lib/orders.js`: `add`, `get`, `cancel`, `list`.
- `lib/ledger.js`: Khata customers, `chargeOrderToKhata`, `recordSettlement`.
- `lib/reports.js`: dashboard summary and `getGstReconciliation` (ledger vs invoice figures).
- `lib/invoice.js`: `computeInvoiceFigures` and printable HTML `render` for an order.

## Commands
- Install: `npm install`
- Start: `npm start` (http://localhost:3000, `PORT` overrides). It reads and writes `data/db.json`.
- Test: `node --test` (the `npm test` script is still the npm placeholder).

## Rules
1. Write characterization tests before changing behaviour.
2. Change only the module(s) the ticket is about.
3. Tests never read or write `data/db.json`; they use in-memory data.
4. Add no dependencies.
5. Make the smallest fix that works.

## Current ticket
Invoice total and GST breakdown do not match what the customer was billed.
Allowed files: `lib/invoice.js` (`lib/tax.js` only if truly needed). Tests live in `test/invoice.test.js`.
Reference only: `lib/pricing.js`, `lib/tax.js`, `lib/coupons.js`, `config.js`.
