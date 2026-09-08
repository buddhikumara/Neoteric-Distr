import { test } from "node:test";
import assert from "node:assert/strict";
import { profitReport } from "./profit-report.ts";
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
