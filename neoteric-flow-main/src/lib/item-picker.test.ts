import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import {
  defaultCatalog,
  readCatalog,
  saveItem,
  saveGoodsReceipt,
  type GoodsReceipt,
} from "./catalog.ts";
import {
  searchItems,
  resolveTypedItem,
  addInvoiceItem,
  addReceiptItem,
  changeInvoiceCustomerType,
} from "./item-picker.ts";
import { readInvoices, saveInvoice, totals, type Invoice } from "./invoices.ts";
import { invoiceDocument, receiptDocument, loadingChecklistDocument } from "./documents.ts";

const values = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  value: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  },
  configurable: true,
});
beforeEach(() => values.clear());
const invoice = (): Invoice => ({
  id: crypto.randomUUID(),
  number: "Pending",
  customerId: "CUS-001",
  date: "2026-09-07",
  dueDate: "2026-09-21",
  status: "Draft",
  warehouse: "Main Warehouse",
  lines: [],
  tax: 0,
  paid: 0,
  notes: "",
});
const receipt = (): GoodsReceipt => ({
  id: crypto.randomUUID(),
  number: "Pending",
  date: "2026-09-07",
  supplierId: "SUP-001",
  supplierInvoice: "TEST-001",
  warehouse: "Main Warehouse",
  status: "Draft",
  lines: [],
  notes: "",
});
test("search matches name, case-insensitive item code, SKU and leading-zero barcode", () => {
  const items = defaultCatalog().items;
  items[0]!.barcode = "001234567890";
  for (const query of ["usb charger", " itm-1001 ", "sku-1001", "001234567890"]) {
    const results = searchItems(items, "Main Warehouse", query);
    assert.equal(results[0]?.id, "ITM-1001");
  }
  assert.equal(searchItems(items, "Dispatch Warehouse", "charger").length, 0);
  items[0]!.status = "Inactive";
  assert.equal(searchItems(items, "Main Warehouse", "001234567890").length, 0);
});
test("ambiguous partial searches require selection; unique barcode resolves exactly", () => {
  const items = defaultCatalog().items;
  items[0]!.barcode = "001234";
  assert.equal(resolveTypedItem(searchItems(items, "Main Warehouse", "itm"), "itm"), undefined);
  assert.equal(
    resolveTypedItem(searchItems(items, "Main Warehouse", "001234"), "001234")?.id,
    "ITM-1001",
  );
  assert.equal(
    resolveTypedItem(searchItems(items, "Main Warehouse", "not found"), "not found"),
    undefined,
  );
});
test("invoice grid merges matching items and checks cumulative stock", () => {
  const items = defaultCatalog().items;
  const p = items[1]!;
  const first = addInvoiceItem(invoice(), p, 20, [], items);
  const second = addInvoiceItem(first, p, 10, [], items);
  assert.equal(second.lines.length, 1);
  assert.equal(second.lines[0]?.quantity, 30);
  assert.equal(totals(second).total, 37500);
  assert.throws(() => addInvoiceItem(second, p, 13, [], items), /Only 12 more/);
  assert.throws(() => addInvoiceItem(second, p, 0, [], items), /whole quantity/);
  assert.throws(() => addInvoiceItem(second, p, 1.5, [], items), /whole quantity/);
  assert.throws(() => addInvoiceItem({ ...second, status: "Confirmed" }, p, 1, [], items), /draft/);
});
test("invoice stock override adds zero stock items but preserves quantity validation", () => {
  const items = defaultCatalog().items;
  const item = { ...items[0]!, stock: 0 };
  const products = items.map((entry) => (entry.id === item.id ? item : entry));
  const draft = { ...invoice(), allowNegativeStock: true };
  assert.equal(addInvoiceItem(draft, item, 2, [], products).lines[0]!.quantity, 2);
  assert.throws(() => addInvoiceItem(draft, item, 0, [], products), /whole quantity/);
  assert.throws(
    () => addInvoiceItem({ ...draft, allowNegativeStock: false }, item, 2, [], products),
    /Only 0 more/,
  );
});

test("only collected draft orders can explicitly accept shortages", () => {
  const items = defaultCatalog().items;
  const item = { ...items[0]!, stock: 0 };
  const products = items.map((p) => (p.id === item.id ? item : p));
  const order = { ...invoice(), source: "Order Collection" as const };
  assert.throws(() => addInvoiceItem(order, item, 2, [], products), /Only 0 more/);
  const added = addInvoiceItem(order, item, 2, [], products, true);
  assert.equal(added.lines[0]?.quantity, 2);
  assert.throws(() => addInvoiceItem(invoice(), item, 2, [], products, true), /Only 0 more/);
  assert.throws(() => addInvoiceItem(order, item, 0, [], products, true), /whole quantity/);
});

test("item design notes persist, print and keep subsequent additions separate", () => {
  const catalog = defaultCatalog();
  const item = catalog.items[0]!;
  const order = addInvoiceItem(
    { ...invoice(), source: "Order Collection" },
    item,
    3,
    [],
    catalog.items,
  );
  order.lines[0]!.notes = "Design 1 - 2 pcs; Design 2 - 1 pc";
  const next = addInvoiceItem(order, item, 1, [], catalog.items);
  assert.equal(next.lines.length, 2);
  assert.equal(next.lines[0]!.quantity, 3);
  const saved = saveInvoice(next, false);
  const reloaded = readInvoices().find((i) => i.id === saved.id)!;
  assert.equal(reloaded.lines[0]!.notes, order.lines[0]!.notes);
  assert.match(String(invoiceDocument(reloaded, catalog).rows[0]![1]), /Design 1 - 2 pcs/);
  assert.match(String(loadingChecklistDocument(reloaded, catalog).rows[0]![1]), /Design 2 - 1 pc/);
  assert.equal(totals(reloaded).total, totals(next).total);
});

test("adding preserves manually discounted or repriced rows", () => {
  const items = defaultCatalog().items;
  const p = items[0]!;
  let first = addInvoiceItem(invoice(), p, 2, [], items);
  first = { ...first, lines: first.lines.map((l) => ({ ...l, discount: 10 })) };
  const next = addInvoiceItem(first, p, 1, [], items);
  assert.equal(next.lines.length, 2);
  assert.equal(next.lines[0]?.discount, 10);
  assert.equal(next.lines[0]?.quantity, 2);
});
test("searched invoice items survive save, reload and PDF data generation", () => {
  const p = { ...readCatalog().items[0]!, barcode: "001234567890" };
  saveItem(p);
  const products = readCatalog().items;
  const selected = resolveTypedItem(searchItems(products, p.warehouse, p.barcode), p.barcode)!;
  const saved = saveInvoice(addInvoiceItem(invoice(), selected, 3, [], products), true);
  const reloaded = readInvoices().find((i) => i.id === saved.id)!;
  saveItem({ ...p, name: "Later name", code: "CHANGED-CODE", barcode: "999999" });
  const pdf = invoiceDocument(reloaded, readCatalog());
  assert.equal(pdf.rows.length, 1);
  assert.equal(pdf.rows[0]?.[2], 3);
  assert.equal(pdf.rows[0]?.[5], "LKR 7,950.00");
  assert.match(String(pdf.rows[0]?.[1]), /USB-C 20W Charger/);
  assert.match(String(pdf.rows[0]?.[1]), /ITM-1001/);
  assert.match(String(pdf.rows[0]?.[1]), /001234567890/);
});
test("GRN search additions persist and print their saved identifiers", () => {
  const p = { ...readCatalog().items[0]!, barcode: "009999" };
  saveItem(p);
  const first = addReceiptItem(receipt(), p, 5);
  const next = addReceiptItem(first, p, 3);
  assert.equal(next.lines.length, 1);
  assert.equal(next.lines[0]?.quantity, 8);
  const saved = saveGoodsReceipt(next, true).receipts[0]!;
  assert.equal(readCatalog().items.find((i) => i.id === p.id)?.stock, 256);
  saveItem({ ...p, name: "Changed product", barcode: "new-code" });
  const pdf = receiptDocument(saved, readCatalog());
  assert.match(String(pdf.rows[0]?.[0]), /009999/);
  assert.equal(pdf.rows[0]?.[1], 8);
  assert.throws(() => addReceiptItem(saved, p, 1), /Posted/);
});

test("wholesale selection prices new and existing rows and survives saving", () => {
  const items = readCatalog().items;
  const item = { ...items[0]!, price: 100, wholesale: 75 };
  saveItem(item);
  const products = readCatalog().items;
  const retail = addInvoiceItem(invoice(), item, 2, [], products);
  assert.equal(retail.lines[0]?.price, 100);
  const wholesale = changeInvoiceCustomerType(retail, "Wholesale", products);
  assert.equal(totals(wholesale).total, 150);
  const added = addInvoiceItem(wholesale, item, 1, [], products);
  assert.equal(added.lines.length, 1);
  assert.equal(totals(added).total, 225);
  const saved = saveInvoice({ ...added, source: "Order Collection" }, false);
  assert.equal(readInvoices().find((i) => i.id === saved.id)?.source, "Order Collection");
  assert.equal(readInvoices().find((i) => i.id === saved.id)?.customerType, "Wholesale");
  assert.equal(changeInvoiceCustomerType(added, "Retail", products).lines[0]?.price, 100);
  assert.throws(
    () => changeInvoiceCustomerType({ ...added, status: "Confirmed" }, "Retail", products),
    /draft/,
  );
});

test("reseller pricing applies to existing and new invoice lines and persists", () => {
  const item = { ...readCatalog().items[0]!, price: 100, wholesale: 75, reseller: 60.25 };
  saveItem(item);
  const products = readCatalog().items;
  const retail = addInvoiceItem(invoice(), item, 2, [], products);
  const reseller = changeInvoiceCustomerType(retail, "Reseller", products);
  assert.equal(reseller.lines[0]?.price, 60.25);
  assert.equal(totals(reseller).total, 120.5);
  const added = addInvoiceItem(reseller, item, 1, [], products);
  assert.equal(added.lines.length, 1);
  assert.equal(totals(added).total, 180.75);
  const saved = saveInvoice(added, false);
  const loaded = readInvoices().find((entry) => entry.id === saved.id)!;
  assert.equal(loaded.customerType, "Reseller");
  assert.equal(loaded.lines[0]?.price, 60.25);
  assert.equal(changeInvoiceCustomerType(loaded, "Retail", products).lines[0]?.price, 100);
  assert.equal(changeInvoiceCustomerType(loaded, "Wholesale", products).lines[0]?.price, 75);
  assert.throws(
    () => changeInvoiceCustomerType({ ...loaded, status: "Confirmed" }, "Reseller", products),
    /draft/,
  );
  const fresh = addInvoiceItem({ ...invoice(), customerType: "Reseller" }, item, 1, [], products);
  assert.equal(fresh.lines[0]?.price, 60.25);
});
