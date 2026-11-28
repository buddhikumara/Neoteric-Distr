import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultCatalog } from "./catalog.ts";
import { itemMovements } from "./item-movements.ts";
import { stockSummary } from "./accounts.ts";
import type { Invoice } from "./invoices.ts";
test("movement balances reconcile with stock; drafts, voids and date boundaries are correct", () => {
  const catalog = defaultCatalog();
  const item = catalog.items[0]!;
  catalog.items = [{ ...item, stock: 15 }];
  catalog.receipts = [
    {
      id: "grn",
      number: "GRN-1",
      date: "2026-09-02",
      supplierId: item.supplierId,
      supplierInvoice: "",
      warehouse: item.warehouse,
      status: "Posted",
      notes: "",
      lines: [{ id: "l", productId: item.id, quantity: 5, cost: 1 }],
    },
  ];
  const invoice = {
    id: "inv",
    number: "INV-1",
    date: "2026-09-03",
    dueDate: "2026-09-03",
    customerId: "c",
    status: "Confirmed",
    warehouse: item.warehouse,
    paid: 0,
    notes: "",
    tax: 0,
    lines: [
      { id: "a", productId: item.id, quantity: 2, price: 1, discount: 0 },
      { id: "b", productId: item.id, quantity: 1, price: 1, discount: 0 },
    ],
  } as Invoice;
  const invoices: Invoice[] = [
    invoice,
    { ...invoice, id: "draft", number: "INV-2", status: "Draft" },
    { ...invoice, id: "void", number: "INV-3", status: "Void" },
  ];
  const all = itemMovements(catalog, invoices);
  assert.deepEqual(
    all.map((m) => m.balance),
    [10, 15, 12],
  );
  assert.equal(all.at(-1)!.balance, stockSummary(catalog, invoices)[0]!.available);
  const history = itemMovements(catalog, invoices, { includeInactive: true });
  assert.equal(history.length, 5);
  assert.equal(history.at(-1)!.balance, 12);
  const period = itemMovements(catalog, invoices, { from: "2026-09-03", to: "2026-09-03" });
  assert.deepEqual(
    period.map((m) => m.balance),
    [15, 12],
  );
  assert.equal(itemMovements(catalog, invoices, { to: "2026-09-01" }).at(-1)!.balance, 10);
  assert.equal(itemMovements(catalog, invoices, { warehouse: "Other" }).length, 0);
  assert.throws(
    () => itemMovements(catalog, invoices, { from: "2026-09-04", to: "2026-09-01" }),
    /From date/,
  );
});
