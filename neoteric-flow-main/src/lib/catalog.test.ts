import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import {
  addReference,
  bulkUpdateItems,
  catalogKey,
  defaultCatalog,
  readCatalog,
  saveGoodsReceipt,
  recordSupplierPayment,
  supplierReceiptBalance,
  saveItem,
  saveSupplier,
  type GoodsReceipt,
  type Item,
  type Supplier,
} from "./catalog.ts";
import { available, readInvoices, saveInvoice, type Invoice } from "./invoices.ts";

const data = new Map<string, string>();
let storageFull = false;
Object.defineProperty(globalThis, "localStorage", {
  value: {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (storageFull) throw new Error("Quota exceeded");
      data.set(key, value);
    },
  },
  configurable: true,
});
beforeEach(() => {
  data.clear();
  storageFull = false;
});
const product = (patch: Partial<Item> = {}): Item => ({
  ...defaultCatalog().items[0]!,
  id: "new-item",
  code: "ITM-1007",
  sku: "NEW-SKU",
  name: "New product",
  image: "",
  ...patch,
});
const supplier = (patch: Partial<Supplier> = {}): Supplier => ({
  ...defaultCatalog().suppliers[0]!,
  id: "new-supplier",
  code: "SUP-004",
  name: "Registered Supplier",
  ...patch,
});
const receipt = (patch: Partial<GoodsReceipt> = {}): GoodsReceipt => ({
  id: crypto.randomUUID(),
  number: "Pending",
  supplierId: "SUP-001",
  supplierInvoice: "SUP-REF-001",
  date: "2026-09-07",
  warehouse: "Main Warehouse",
  status: "Draft",
  notes: "",
  lines: [{ id: "1", productId: "ITM-1001", quantity: 10, cost: 1850 }],
  ...patch,
});
const invoice = (patch: Partial<Invoice> = {}): Invoice => ({
  id: crypto.randomUUID(),
  number: "Pending",
  customerId: "CUS-001",
  date: "2026-09-07",
  dueDate: "2026-09-21",
  status: "Draft",
  lines: [{ id: "1", productId: "ITM-1001", quantity: 2, price: 2650, discount: 0 }],
  tax: 0,
  paid: 0,
  notes: "",
  ...patch,
});

test("first load supplies complete demo catalog without overwriting storage", () => {
  assert.equal(readCatalog().items.length, 6);
  assert.equal(readCatalog().suppliers.length, 3);
  assert.equal(data.has(catalogKey), false);
});
test("supplier registration and dropdown additions persist and connect to new items", () => {
  saveSupplier(supplier());
  addReference("categories", "Networking");
  addReference("subcategories", "Routers", "Networking");
  addReference("brands", "Test Brand");
  saveItem(
    product({
      supplierId: "new-supplier",
      category: "Networking",
      subcategory: "Routers",
      brand: "Test Brand",
    }),
  );
  const reloaded = readCatalog();
  assert.equal(reloaded.items.at(-1)?.supplierId, "new-supplier");
  assert.equal(reloaded.items.at(-1)?.category, "Networking");
  assert.equal(reloaded.suppliers.at(-1)?.name, "Registered Supplier");
  assert.throws(() => addReference("brands", "test brand"), /already exists/);
  assert.throws(() => addReference("subcategories", "Invalid", "Unknown"), /parent category/);
});
test("duplicate codes, SKU, barcode and supplier identity are rejected", () => {
  saveItem(product({ barcode: "123456" }));
  assert.throws(() => saveItem(product({ id: "another" })), /code/);
  assert.throws(() => saveItem(product({ id: "another", code: "ITM-1008" })), /sku/);
  assert.throws(
    () => saveItem(product({ id: "another", code: "ITM-1008", sku: "ANOTHER", barcode: "123456" })),
    /barcode/,
  );
  saveSupplier(supplier({ registration: "REG-123" }));
  assert.throws(() => saveSupplier(supplier({ id: "another" })), /code/);
  assert.throws(() => saveSupplier(supplier({ id: "another", code: "SUP-005" })), /name/);
  assert.throws(
    () =>
      saveSupplier(
        supplier({ id: "another", code: "SUP-005", name: "Other", registration: "reg-123" }),
      ),
    /registration/,
  );
});
test("invalid references, images and monetary values never persist", () => {
  for (const patch of [
    { category: "Missing" },
    { subcategory: "Earbuds" },
    { supplierId: "Missing" },
    { stock: -1 },
    { price: 10.001 },
    { image: "javascript:alert(1)" },
  ]) {
    assert.throws(() => saveItem(product(patch)));
    assert.equal(data.has(catalogKey), false);
  }
  assert.throws(() => saveSupplier(supplier({ email: "not-an-email" })));
});
test("inactive suppliers cannot be assigned to new items or GRNs", () => {
  saveSupplier(supplier({ status: "Inactive" }));
  assert.throws(() => saveItem(product({ supplierId: "new-supplier" })), /active supplier/);
  assert.throws(
    () => saveGoodsReceipt(receipt({ supplierId: "new-supplier" }), true),
    /active supplier/,
  );
});
test("editing an existing item preserves stock and warehouse", () => {
  const p = readCatalog().items[0]!;
  saveItem({ ...p, name: "Renamed charger", stock: 999 });
  assert.equal(readCatalog().items.find((i) => i.id === p.id)?.stock, 248);
  assert.throws(
    () => saveItem({ ...p, warehouse: "Dispatch Warehouse" }),
    /warehouse cannot be changed/,
  );
});
test("saved items are invoiceable and confirmed descriptions survive catalog edits", () => {
  const p = product({ stock: 5 });
  saveItem(p);
  const saved = saveInvoice(
    invoice({ lines: [{ id: "1", productId: p.id, quantity: 2, price: p.price, discount: 0 }] }),
    true,
  );
  assert.equal(saved.lines[0]?.productName, "New product");
  assert.equal(available(p.id, readInvoices()), 3);
  saveItem({ ...p, name: "Changed name", status: "Inactive" });
  assert.equal(readInvoices()[0]?.lines[0]?.productName, "New product");
  assert.throws(() => saveInvoice(invoice({ lines: saved.lines }), true), /Inactive/);
});
test("GRN draft does not alter stock, posting adds stock exactly once", () => {
  const draft = saveGoodsReceipt(receipt(), false).receipts[0]!;
  assert.equal(available("ITM-1001", []), 248);
  const posted = saveGoodsReceipt(draft, true).receipts[0]!;
  assert.equal(posted.number, draft.number);
  assert.equal(available("ITM-1001", []), 258);
  assert.throws(() => saveGoodsReceipt(draft, true), /already been posted/);
  assert.equal(available("ITM-1001", []), 258);
  assert.throws(() => saveGoodsReceipt(receipt(), true), /already recorded/);
});
test("GRN and invoice warehouse validation prevent misallocated stock", () => {
  assert.throws(
    () => saveGoodsReceipt(receipt({ warehouse: "Dispatch Warehouse" }), true),
    /warehouse/,
  );
  assert.equal(available("ITM-1001", []), 248);
  assert.throws(() => saveInvoice(invoice({ warehouse: "Dispatch Warehouse" }), true), /warehouse/);
});
test("invalid later GRN line rolls back the entire receipt", () => {
  assert.throws(() =>
    saveGoodsReceipt(
      receipt({
        lines: [
          { id: "1", productId: "ITM-1001", quantity: 10, cost: 1850 },
          { id: "2", productId: "missing", quantity: 1, cost: 10 },
        ],
      }),
      true,
    ),
  );
  assert.equal(available("ITM-1001", []), 248);
  assert.equal(readCatalog().receipts.length, 0);
});
test("storage failures preserve the previous catalog and report failure", () => {
  saveSupplier(supplier());
  const before = data.get(catalogKey);
  storageFull = true;
  assert.throws(() => saveItem(product()), /Could not save/);
  assert.equal(data.get(catalogKey), before);
});
test("corrupted catalog blocks writes without silently reseeding", () => {
  data.set(catalogKey, "invalid-json");
  assert.throws(() => saveItem(product()));
  assert.equal(data.get(catalogKey), "invalid-json");
});

test("supplier payments persist methods and reject duplicates and overpayments", () => {
  saveGoodsReceipt(receipt(), true);
  const grn = readCatalog().receipts[0]!;
  const payment = {
    id: "payment-1",
    date: "2026-09-07",
    amount: 100,
    method: "Bank Transfer" as const,
    reference: "BANK-1",
  };
  recordSupplierPayment(grn.id, payment);
  const reloaded = readCatalog().receipts[0]!;
  assert.equal(reloaded.payments?.[0]?.method, "Bank Transfer");
  assert.equal(supplierReceiptBalance(reloaded).balance, 18400);
  assert.throws(() => recordSupplierPayment(grn.id, payment), /already/);
  assert.throws(
    () => recordSupplierPayment(grn.id, { ...payment, id: "2", amount: 18401 }),
    /exceeds/,
  );
  assert.equal(supplierReceiptBalance(readCatalog().receipts[0]!).paid, 100);
});

test("bulk updates preserve stock and roll back every row if one row fails", () => {
  const items = readCatalog().items;
  bulkUpdateItems([{ code: items[0]!.code, changes: { price: 3000, wholesale: 2800 } }]);
  assert.equal(readCatalog().items.find((item) => item.id === items[0]!.id)?.price, 3000);
  assert.equal(
    readCatalog().items.find((item) => item.id === items[0]!.id)?.stock,
    items[0]!.stock,
  );
  assert.throws(
    () =>
      bulkUpdateItems([
        { code: items[0]!.code, changes: { price: 1 } },
        { code: items[1]!.code, changes: { category: "Missing" } },
      ]),
    /category/,
  );
  assert.equal(readCatalog().items.find((item) => item.id === items[0]!.id)?.price, 3000);
});


test("reseller prices persist, validate and support older catalog records", () => {
  const legacy = defaultCatalog();
  const raw = JSON.parse(JSON.stringify(legacy));
  delete raw.items[0].reseller;
  localStorage.setItem(catalogKey, JSON.stringify(raw));
  assert.equal(readCatalog().items[0]!.reseller, 0);
  const item = product({ reseller: 1250.50 });
  saveItem(item);
  assert.equal(readCatalog().items.find((entry) => entry.id === item.id)?.reseller, 1250.50);
  bulkUpdateItems([{ code: item.code, changes: { reseller: 1100.25 } }]);
  assert.equal(readCatalog().items.find((entry) => entry.id === item.id)?.reseller, 1100.25);
  assert.throws(() => saveItem({ ...item, reseller: -1 }));
  assert.throws(() => saveItem({ ...item, reseller: 1.234 }));
});
