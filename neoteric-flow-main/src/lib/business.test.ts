import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { defaultCompany, readCompany, saveCompany, selectCompany, addDays } from "./company.ts";
import { readCustomers, saveCustomer, seedCustomers } from "./customers.ts";
import { readCatalog, renameCategory, saveGoodsReceipt, saveItem } from "./catalog.ts";
import { readInvoices, saveInvoice, updateFinalized, totals, type Invoice } from "./invoices.ts";
import { customerBalance, reminderDraft, stockSummary } from "./accounts.ts";
const values = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  value: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  },
  configurable: true,
});
beforeEach(() => values.clear());
const invoice = (patch: Partial<Invoice> = {}): Invoice => ({
  id: crypto.randomUUID(),
  number: "Pending",
  customerId: "CUS-001",
  date: "2026-09-01",
  dueDate: "2026-09-10",
  status: "Draft",
  lines: [{ id: "1", productId: "ITM-1001", quantity: 2, price: 2650, discount: 0 }],
  tax: 0,
  paid: 0,
  notes: "",
  ...patch,
});
test("category and subcategory rename preserves all item relationships", () => {
  renameCategory("categories", "Audio", "Sound");
  let data = readCatalog();
  assert.equal(data.items.find((p) => p.id === "ITM-1003")?.category, "Sound");
  assert.ok(
    data.references.subcategories.some((s) => s.category === "Sound" && s.name === "Speakers"),
  );
  renameCategory("subcategories", "Speakers", "Wireless Speakers", "Sound");
  data = readCatalog();
  const speaker = data.items.find((p) => p.id === "ITM-1003")!;
  assert.equal(speaker.subcategory, "Wireless Speakers");
  saveItem({ ...speaker, description: "Updated" });
  assert.throws(() => renameCategory("categories", "Sound", "Cables"), /already exists/);
  assert.equal(readCatalog().items.find((p) => p.id === speaker.id)?.description, "Updated");
});
test("company switching isolates customer, item, GRN and invoice records without deleting originals", () => {
  saveInvoice(invoice(), true);
  saveCustomer({ ...seedCustomers[0]!, email: "accounts@example.com" });
  saveCompany({
    ...defaultCompany,
    id: "second",
    code: "SECOND",
    name: "Second Company",
    color: "#bc451d",
    invoicePrefix: "SALE",
  });
  selectCompany("second");
  assert.equal(readCustomers().length, 0);
  assert.equal(readInvoices().length, 0);
  assert.equal(readCatalog().items.length, 0);
  assert.equal(readCatalog().suppliers.length, 0);
  assert.equal(readCatalog().receipts.length, 0);
  assert.equal(readCompany().color, "#bc451d");
  selectCompany("default");
  assert.equal(readInvoices().length, 1);
  assert.equal(readCustomers().find((c) => c.id === "CUS-001")?.email, "accounts@example.com");
  assert.equal(readCatalog().items.length, 6);
});
test("company invoice prefix is used only for new invoice numbers", () => {
  const old = saveInvoice(invoice(), false);
  saveCompany({ ...defaultCompany, invoicePrefix: "JK" });
  const next = saveInvoice(invoice(), false);
  assert.match(next.number, /^JK-/);
  assert.equal(saveInvoice(old, true).number, old.number);
});
test("customer credit period and limit are enforced on credit sales", () => {
  saveCustomer({ ...seedCustomers[0]!, creditDays: 7, limit: 255000 });
  assert.throws(() => saveInvoice(invoice(), true), /credit term/);
  assert.throws(() => saveInvoice(invoice({ dueDate: "2026-09-07" }), true), /credit limit/);
  saveInvoice(invoice({ dueDate: "2026-09-07", paid: 1000 }), true);
  assert.equal(addDays("2026-12-28", 7), "2027-01-04");
});
test("overdue excludes paid, void, draft and due-today invoices", () => {
  const c = { ...seedCustomers[0]!, opening: 0, email: "test@example.com" };
  saveCustomer(c);
  const overdue = saveInvoice(invoice(), true);
  const dueToday = saveInvoice(invoice({ dueDate: "2026-09-20" }), true);
  const paid = saveInvoice(invoice({ paid: 5300 }), true);
  const voided = saveInvoice(invoice(), true);
  updateFinalized(voided.id, "void");
  saveInvoice(invoice(), false);
  const balance = customerBalance(c, readInvoices(), "2026-09-20");
  assert.equal(balance.overdue, 5300);
  assert.equal(balance.outstanding, 10600);
  assert.deepEqual(
    balance.overdueInvoices.map((i) => i.id),
    [overdue.id],
  );
  assert.equal(totals(paid).balance, 0);
  assert.ok(dueToday.id);
  updateFinalized(overdue.id, "payment", 2000);
  assert.equal(customerBalance(c, readInvoices(), "2026-09-20").overdue, 3300);
});
test("reminders use only overdue amounts and respect email and opt-out settings", () => {
  const c = {
    ...seedCustomers[0]!,
    opening: 100,
    email: "test@example.com",
    openingDueDate: "2026-08-01",
  };
  saveCustomer(c);
  saveInvoice(invoice(), true);
  const draft = reminderDraft(c, readInvoices(), defaultCompany, "2026-09-20");
  assert.equal(draft.to, c.email);
  assert.match(draft.body, /5400\.00/);
  assert.match(draft.body, /Opening balance/);
  assert.match(draft.body, /INV-/);
  assert.throws(() => reminderDraft({ ...c, email: "" }, readInvoices(), defaultCompany), /email/);
  assert.throws(
    () => reminderDraft({ ...c, reminders: false }, readInvoices(), defaultCompany),
    /disabled/,
  );
});
test("stock formula and weighted cost use remaining quantities when receiving goods", () => {
  saveInvoice(invoice(), true);
  saveGoodsReceipt(
    {
      id: "grn",
      number: "Pending",
      date: "2026-09-20",
      supplierId: "SUP-001",
      supplierInvoice: "NEW",
      warehouse: "Main Warehouse",
      status: "Draft",
      notes: "",
      lines: [{ id: "1", productId: "ITM-1001", quantity: 10, cost: 2000 }],
    },
    true,
  );
  const row = stockSummary(readCatalog(), readInvoices()).find((s) => s.item.id === "ITM-1001")!;
  assert.equal(row.opening, 248);
  assert.equal(row.received, 10);
  assert.equal(row.sold, 2);
  assert.equal(row.available, 256);
  assert.equal(row.item.cost, 1855.86);
  assert.equal(row.value, 475100.16);
});
