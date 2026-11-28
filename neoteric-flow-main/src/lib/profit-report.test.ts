import { test } from "node:test";
import assert from "node:assert/strict";
import { profitReport, invoiceProfitReport, pendingOrderProfitReport } from "./profit-report.ts";
import { defaultCatalog } from "./catalog.ts";
import type { Invoice } from "./invoices.ts";
const invoice: Invoice = {
  id: "1",
  number: "INV-1",
  customerId: "1",
  date: "2026-09-08",
  dueDate: "2026-09-08",
  status: "Confirmed",
  tax: 15,
  paid: 0,
  notes: "",
  billDiscountType: "Percent",
  billDiscount: 10,
  lines: [{ id: "1", productId: "1", quantity: 2, price: 100, discount: 10, unitCost: 60 }],
};
test("pending order estimates use current costs, exclude other documents and preserve drafts", () => {
  const order: Invoice = { ...invoice, status: "Draft", source: "Order Collection" };
  const item = { ...defaultCatalog().items[0]!, id: "1", cost: 100 };
  const result = pendingOrderProfitReport([order, invoice, { ...order, status: "Void" }, { ...order, source: undefined }], [item]);
  assert.equal(result.entries.length, 1);
  assert.equal(result.summary.netSales, 162);
  assert.equal(result.summary.cost, 200);
  assert.equal(result.summary.profit, -38);
  assert.equal(result.entries[0]!.margin, -23.46);
  assert.equal(order.status, "Draft");
  assert.equal(order.lines[0]!.unitCost, 60);
  assert.equal(pendingOrderProfitReport([order], []).summary.profit, null);
  assert.equal(pendingOrderProfitReport([order], [{ ...item, cost: 0 }]).summary.profit, 162);
  assert.equal(pendingOrderProfitReport([], [item]).summary.profit, 0);
});

test("profit excludes tax and drafts, applies both discounts and uses historical cost", () => {
  assert.deepEqual(
    profitReport([invoice, { ...invoice, status: "Draft" }, { ...invoice, status: "Void" }]),
    { grossSales: 200, discounts: 38, netSales: 162, cost: 120, profit: 42, missingCosts: 0 },
  );
});
test("missing historical cost is unavailable, zero cost remains valid and losses remain negative", () => {
  assert.equal(
    profitReport([
      { ...invoice, lines: invoice.lines.map((line) => ({ ...line, unitCost: undefined })) },
    ]).profit,
    null,
  );
  assert.equal(
    profitReport([{ ...invoice, lines: invoice.lines.map((line) => ({ ...line, unitCost: 0 })) }])
      .profit,
    162,
  );
  assert.equal(
    profitReport([{ ...invoice, lines: invoice.lines.map((line) => ({ ...line, unitCost: 100 })) }])
      .profit,
    -38,
  );
  assert.equal(profitReport([]).profit, 0);
});

test("invoice details reconcile to summary and show losses and missing costs", () => {
  const loss = {
    ...invoice,
    id: "loss",
    number: "INV-2",
    lines: invoice.lines.map((line) => ({ ...line, unitCost: 100 })),
  };
  const invoices = [loss, invoice, { ...invoice, status: "Draft" as const }];
  const details = invoiceProfitReport(invoices);
  assert.deepEqual(
    details.map((entry) => entry.invoice.number),
    ["INV-1", "INV-2"],
  );
  const summary = profitReport(invoices);
  for (const field of ["grossSales", "discounts", "netSales", "cost", "profit"] as const)
    assert.equal(
      details.reduce((sum, row) => sum + (row[field] ?? 0), 0),
      summary[field],
    );
  assert.equal(details[0]!.margin, 25.93);
  assert.equal(details[1]!.profit, -38);
  assert.equal(details[1]!.margin, -23.46);
  const missing = {
    ...invoice,
    lines: invoice.lines.map((line) => ({ ...line, unitCost: undefined })),
  };
  assert.equal(invoiceProfitReport([missing])[0]!.profit, null);
  assert.equal(invoiceProfitReport([missing])[0]!.margin, null);
  assert.equal(profitReport([invoice, missing]).profit, null);
  assert.deepEqual(invoiceProfitReport([]), []);
});

test("invoice profits account for restocked and damaged returns and zero sales", () => {
  const returned: Invoice = {
    ...invoice,
    returns: [
      {
        id: "return",
        date: "2026-09-09",
        reason: "Return",
        credit: 0,
        refund: 0,
        refundMethod: "Cash",
        lines: [{ lineId: "1", quantity: 1, restock: true }],
      },
    ],
  };
  const restocked = invoiceProfitReport([returned])[0]!;
  assert.equal(restocked.netSales, 81);
  assert.equal(restocked.cost, 60);
  assert.equal(restocked.profit, 21);
  const damaged = invoiceProfitReport([
    {
      ...returned,
      returns: [
        { ...returned.returns![0]!, lines: [{ lineId: "1", quantity: 1, restock: false }] },
      ],
    },
  ])[0]!;
  assert.equal(damaged.cost, 120);
  assert.equal(damaged.profit, -39);
  const fullyReturned = invoiceProfitReport([
    { ...returned, returns: [{ ...returned.returns![0]!, lines: [{ lineId: "1", quantity: 2 }] }] },
  ])[0]!;
  assert.equal(fullyReturned.netSales, 0);
  assert.equal(fullyReturned.cost, 0);
  assert.equal(fullyReturned.profit, 0);
  assert.equal(fullyReturned.margin, null);
});
