// Tests for lib/invoice.js (ticket: invoice GST mismatch).
// First part: characterization tests that pinned what the code did before the fix.
// Second part: regression tests that the invoice equals what checkout billed.
// In-memory data only: nothing here reads or writes data/db.json.
const test = require('node:test');
const assert = require('node:assert');

const invoice = require('../lib/invoice');
const pricing = require('../lib/pricing');

// Line items shaped exactly like routes/orders.js stores them
// (id, sku, name, hsn, price, qty; no gstRate field).
function item(id, hsn, price, qty) {
  return { id: id, sku: 'SKU-' + id, name: 'Item ' + id, hsn: hsn, price: price, qty: qty };
}

// Modelled on seeded orders #1001, #1002, #1004, #1007 and #1008.
const ORDERS = {
  1001: { items: [item(8, '0902', 140, 2), item(2, '0713', 165, 2)], coupon: '' },     // 18% + 5%, no coupon
  1002: { items: [item(1, '1006', 640, 1), item(4, '1512', 190, 2)], coupon: 'SAVE10' }, // 5% + 5%, 10% coupon
  1004: { items: [item(5, '1508', 1120, 2)], coupon: 'SAVE10' },                        // 5%, SAVE10 cap (150) applies
  1007: { items: [item(6, '0405', 450, 2), item(4, '1512', 190, 2)], coupon: '' },       // 12% + 5%, no coupon
  1008: { items: [item(8, '0902', 140, 1), item(12, '2106', 180, 2)], coupon: '' }       // all 18%, no coupon
};

function figures(id) {
  return invoice.computeInvoiceFigures(ORDERS[id]);
}

function ledger(id) {
  return pricing.computeTotals(ORDERS[id].items, ORDERS[id].coupon);
}

function pick(f) {
  return { subtotal: f.subtotal, discount: f.discount, tax: f.tax, cgst: f.cgst, sgst: f.sgst, total: f.total };
}

test('checkout (pricing.computeTotals) is the reference: totals billed to the customer', () => {
  assert.deepStrictEqual(
    [1001, 1002, 1004, 1007, 1008].map((id) => [id, ledger(id).discount, ledger(id).tax, ledger(id).total]),
    [
      [1001, 0, 66.9, 676.9],
      [1002, 102, 45.9, 963.9],
      [1004, 150, 104.5, 2194.5],
      [1007, 0, 127, 1407],
      [1008, 0, 90, 590]
    ]
  );
});

// The four tests below recorded the old (wrong) invoice maths. They were updated
// in the fix commit to the corrected figures (the old values are in git history).
test('FIXED (was CURRENT BEHAVIOUR): #1001 invoice taxes the 5% line at its HSN slab', () => {
  const f = figures(1001);
  assert.deepStrictEqual(pick(f), { subtotal: 610, discount: 0, tax: 66.9, cgst: 33.45, sgst: 33.45, total: 676.9 });
  assert.deepStrictEqual(f.rows.map((r) => [r.hsn, r.gstPercent, r.line, r.lineTax]), [
    ['0902', 18, 280, 50.4],
    ['0713', 5, 330, 16.5] // was 18% -> 59.4
  ]);
});

test('FIXED (was CURRENT BEHAVIOUR): #1002 SAVE10 is applied before tax, on the subtotal', () => {
  const f = figures(1002);
  assert.deepStrictEqual(pick(f), { subtotal: 1020, discount: 102, tax: 45.9, cgst: 22.95, sgst: 22.95, total: 963.9 });
  assert.deepStrictEqual(f.rows.map((r) => [r.gstPercent, r.lineTax]), [[5, 28.8], [5, 17.1]]);
});

test('FIXED (was CURRENT BEHAVIOUR): #1004 SAVE10 respects the 150 maxDiscount cap', () => {
  const f = figures(1004);
  assert.deepStrictEqual(pick(f), { subtotal: 2240, discount: 150, tax: 104.5, cgst: 52.25, sgst: 52.25, total: 2194.5 });
});

test('FIXED (was CURRENT BEHAVIOUR): #1007 invoice taxes the 12% and 5% lines at their slabs', () => {
  const f = figures(1007);
  assert.deepStrictEqual(pick(f), { subtotal: 1280, discount: 0, tax: 127, cgst: 63.5, sgst: 63.5, total: 1407 });
  assert.deepStrictEqual(f.rows.map((r) => r.gstPercent), [12, 5]);
});

test('#1008 (all 18%, no coupon): invoice and checkout agree today', () => {
  const f = figures(1008);
  assert.deepStrictEqual(pick(f), { subtotal: 500, discount: 0, tax: 90, cgst: 45, sgst: 45, total: 590 });
  assert.strictEqual(f.total, ledger(1008).total);
  assert.strictEqual(f.tax, ledger(1008).tax);
});

test('CURRENT BEHAVIOUR: an explicit line gstRate is honoured by the invoice (percent, e.g. 12)', () => {
  const f = invoice.computeInvoiceFigures({ items: [{ name: 'X', price: 100, qty: 1, gstRate: 12 }], coupon: '' });
  assert.deepStrictEqual(pick(f), { subtotal: 100, discount: 0, tax: 12, cgst: 6, sgst: 6, total: 112 });
});

test('CURRENT BEHAVIOUR: invoice row shape (name, sku, hsn, qty, price, gstPercent, line, lineTax)', () => {
  const r = figures(1008).rows[0];
  assert.deepStrictEqual(r, {
    name: 'Item 8', sku: 'SKU-8', hsn: '0902', qty: 1, price: 140, gstPercent: 18, line: 140, lineTax: 25.2
  });
});

test('CURRENT BEHAVIOUR: empty / missing items give an all-zero invoice', () => {
  assert.deepStrictEqual(pick(invoice.computeInvoiceFigures({})), { subtotal: 0, discount: 0, tax: 0, cgst: 0, sgst: 0, total: 0 });
});

// ---------------------------------------------------------------------------
// Regression: the invoice must show exactly what checkout billed.
// ---------------------------------------------------------------------------
ORDERS[1003] = { items: [item(7, '0405', 260, 1), item(8, '0902', 140, 1)], coupon: 'FLAT50' };
ORDERS[1005] = { items: [item(1, '1006', 640, 1), item(12, '2106', 180, 2)], coupon: 'FLAT50' };
ORDERS[1006] = { items: [item(6, '0405', 450, 2), item(9, '0901', 310, 1)], coupon: 'WELCOME' };

[1001, 1002, 1003, 1004, 1005, 1006, 1007, 1008].forEach((id) => {
  test('REGRESSION: invoice #' + id + ' matches checkout subtotal, discount, GST, CGST/SGST and total', () => {
    assert.deepStrictEqual(pick(figures(id)), pick(ledger(id)));
  });

  test('REGRESSION: invoice #' + id + ' uses the HSN slab and post-discount GST per line', () => {
    const rows = figures(id).rows.map((r) => [r.gstPercent, r.lineTax]);
    const lines = ledger(id).lines.map((l) => [l.gstPercent, l.tax]);
    assert.deepStrictEqual(rows, lines);
  });
});

test('REGRESSION: #1002 invoice shows billed figures (discount 102, GST 45.90, total 963.90)', () => {
  assert.deepStrictEqual(pick(figures(1002)), { subtotal: 1020, discount: 102, tax: 45.9, cgst: 22.95, sgst: 22.95, total: 963.9 });
});

test('REGRESSION: #1004 invoice caps SAVE10 at 150 and taxes at the 5% slab', () => {
  assert.deepStrictEqual(pick(figures(1004)), { subtotal: 2240, discount: 150, tax: 104.5, cgst: 52.25, sgst: 52.25, total: 2194.5 });
});

test('REGRESSION: printable invoice raises no reconciliation notice when the ledger total matches', () => {
  const order = Object.assign({ id: 1002, date: '05/01/2022', total: 963.9 }, ORDERS[1002]);
  const html = invoice.render(order);
  assert.ok(html.indexOf('Accountant Reconciliation Notice') === -1);
  assert.ok(html.indexOf('963.90') !== -1);
});
