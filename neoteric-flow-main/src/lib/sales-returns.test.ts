import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { configureStore, memoryStore } from "./storage.ts";
import { defaultCatalog } from "./catalog.ts";
import { defaultCompany } from "./company.ts";
import { seedCustomers } from "./customers.ts";
import {
  saveInvoice,
  readInvoices,
  recordSalesReturn,
  totals,
  available,
  reviseInvoice,
  cancelOrder,
  type Invoice,
} from "./invoices.ts";
import { stockSummary } from "./accounts.ts";
import { itemMovements } from "./item-movements.ts";
import { profitReport } from "./profit-report.ts";
const catalog = defaultCatalog();
const item = catalog.items[0]!;
beforeEach(() => configureStore(() => store));
let store = memoryStore({});
function setup(paid = 0) {
  store = memoryStore({
    "neoteric-companies-v1": JSON.stringify([defaultCompany]),
    "neoteric-catalog-v1": JSON.stringify(catalog),
    "neoteric-customers-v1": JSON.stringify(seedCustomers),
  });
  return saveInvoice(
    {
      id: "sale",
      number: "pending",
      date: "2026-09-10",
      dueDate: "2026-09-10",
      customerId: seedCustomers[0]!.id,
      warehouse: item.warehouse,
      status: "Draft",
      tax: 10,
      paid,
      paymentMethod: "Cash",
      notes: "",
      billDiscountType: "Amount",
      billDiscount: 2,
      lines: [{ id: "line", productId: item.id, quantity: 4, price: 10, discount: 10 }],
    },
    true,
  );
}
const entry = (id: string, quantity: number, restock = true) => ({
  id,
  date: "2026-09-11",
  reason: "Customer return",
  lines: [{ lineId: "line", quantity, restock }],
  refundMethod: "Cash" as const,
});
test("partial credit return restores stock once and full return zeroes all amounts", () => {
  const original = setup();
  const first = recordSalesReturn(original.id, entry("r1", 1));
  assert.equal(first.refund, 0);
  assert.equal(first.credit, 9.35);
  assert.equal(totals(readInvoices()[0]!).balance, 28.05);
  assert.equal(available(item.id, readInvoices(), catalog.items), item.stock - 3);
  assert.throws(() => recordSalesReturn(original.id, entry("r1", 1)), /already recorded/);
  assert.throws(() => recordSalesReturn(original.id, entry("too-many", 4)), /exceeds/);
  recordSalesReturn(original.id, entry("r2", 3));
  assert.equal(totals(readInvoices()[0]!).total, 0);
  assert.equal(available(item.id, readInvoices(), catalog.items), item.stock);
  assert.equal(stockSummary(catalog, readInvoices())[0]!.available, item.stock);
  assert.equal(
    itemMovements(catalog, readInvoices(), { itemId: item.id }).at(-1)!.balance,
    item.stock,
  );
  assert.equal(readInvoices()[0]!.lines[0]!.quantity, 4, "Original sold quantity is retained");
  assert.throws(() => reviseInvoice(readInvoices()[0]!), /returns/);
  assert.throws(() => cancelOrder(original.id, "cancel"), /returns/);
});
test("paid damaged return records refund but does not restore sellable stock", () => {
  const original = setup(37.4);
  const returned = recordSalesReturn(original.id, entry("damaged", 2, false));
  assert.equal(returned.refund, 18.7);
  const saved = readInvoices()[0]!;
  assert.equal(saved.paid, 18.7);
  assert.equal(totals(saved).balance, 0);
  assert.equal(available(item.id, [saved], catalog.items), item.stock - 4);
  assert.equal(profitReport([saved]).cost, 4 * item.cost);
  assert.throws(
    () => recordSalesReturn(original.id, { ...entry("bad", 1), date: "2026-09-09" }),
    /date/,
  );
});
test("fractional, duplicate and unknown lines cannot change stored returns", () => {
  setup();
  for (const input of [
    entry("fraction", 0.5),
    {
      ...entry("duplicate", 1),
      lines: [
        { lineId: "line", quantity: 1 },
        { lineId: "line", quantity: 1 },
      ],
    },
    { ...entry("unknown", 1), lines: [{ lineId: "missing", quantity: 1 }] },
  ])
    assert.throws(() => recordSalesReturn("sale", input));
  assert.equal(readInvoices()[0]!.returns?.length ?? 0, 0);
});
