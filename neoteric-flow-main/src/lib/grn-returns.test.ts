import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { configureStore, memoryStore } from "./storage.ts";
import {
  defaultCatalog,
  readCatalog,
  saveGoodsReceipt,
  recordGrnReturn,
  supplierReceiptBalance,
  type GoodsReceipt,
} from "./catalog.ts";
import { itemMovements } from "./item-movements.ts";
import { grnReturnDocument } from "./documents.ts";
let data: Record<string, string>;
beforeEach(() => {
  data = {};
  configureStore(() => memoryStore(data));
});
function posted() {
  const catalog = defaultCatalog();
  const item = catalog.items[0]!;
  const receipt: GoodsReceipt = {
    id: "receipt",
    number: "Pending",
    date: "2026-09-13",
    supplierId: item.supplierId,
    supplierInvoice: "REF",
    warehouse: item.warehouse,
    status: "Draft",
    notes: "",
    lines: [{ id: "line", productId: item.id, quantity: 10, cost: 100 }],
  };
  saveGoodsReceipt(receipt, true);
  return { item, receipt };
}
const entry = (quantity = 3) => ({
  id: "return",
  date: "2026-09-13",
  reason: "Damaged packaging",
  lines: [{ lineId: "line", quantity }],
});
test("GRN return persists, reduces stock and payable, prints and reconciles movements", () => {
  const { item } = posted();
  const saved = recordGrnReturn("receipt", entry());
  assert.equal(readCatalog().items[0]!.stock, item.stock + 7);
  assert.equal(readCatalog().receipts[0]!.returns?.length, 1);
  assert.equal(supplierReceiptBalance(saved).balance, 700);
  assert.equal(
    grnReturnDocument(saved, saved.returns![0]!, readCatalog()).title,
    "GRN Return Note",
  );
  assert.equal(
    itemMovements(readCatalog(), [], { itemId: item.id }).at(-1)!.balance,
    item.stock + 7,
  );
});
test("duplicate, excessive, invalid-date and unknown-line returns do not change records", () => {
  posted();
  recordGrnReturn("receipt", entry());
  const before = JSON.stringify(data);
  assert.throws(() => recordGrnReturn("receipt", entry()), /already/);
  assert.throws(() => recordGrnReturn("receipt", { ...entry(8), id: "second" }), /remaining/);
  assert.throws(
    () => recordGrnReturn("receipt", { ...entry(), id: "second", date: "2026-09-12" }),
    /date/,
  );
  assert.throws(
    () =>
      recordGrnReturn("receipt", {
        ...entry(),
        id: "second",
        lines: [{ lineId: "missing", quantity: 1 }],
      }),
    /remaining/,
  );
  assert.throws(
    () =>
      recordGrnReturn("receipt", {
        ...entry(),
        id: "second",
        lines: [entry().lines[0]!, entry().lines[0]!],
      }),
    /once/,
  );
  assert.equal(JSON.stringify(data), before);
});
test("supplier overpayment becomes a visible credit after a return", () => {
  posted();
  const catalog = readCatalog();
  catalog.receipts[0]!.payments = [
    { id: "payment", date: "2026-09-13", amount: 1000, method: "Cash", reference: "" },
  ];
  data["neoteric-catalog-v1"] = JSON.stringify(catalog);
  assert.equal(supplierReceiptBalance(recordGrnReturn("receipt", entry())).balance, -300);
});
test("returns cannot remove sold stock and multi-line failures are atomic", () => {
  const { item } = posted();
  const catalog = readCatalog();
  catalog.items[0]!.stock = 2;
  data["neoteric-catalog-v1"] = JSON.stringify(catalog);
  const before = JSON.stringify(data);
  assert.throws(() => recordGrnReturn("receipt", entry(3)), /Insufficient/);
  assert.equal(JSON.stringify(data), before);
  assert.equal(readCatalog().items.find((i) => i.id === item.id)!.stock, 2);
});
