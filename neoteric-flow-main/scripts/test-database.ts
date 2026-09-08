import assert from "node:assert/strict";
import {
  databaseOperation as directOperation,
  databasePool,
  handleDatabaseRequest,
} from "../src/lib/database.server.ts";
import { defaultCompany } from "../src/lib/company.ts";
import { defaultCatalog } from "../src/lib/catalog.ts";
import type { RowDataPacket } from "mysql2/promise";
const companyId = `test-${crypto.randomUUID()}`;
const pool = databasePool();
async function databaseOperation(
  input?: unknown,
): Promise<Awaited<ReturnType<typeof directOperation>>> {
  const target = process.argv[2];
  if (!target) return directOperation(input);
  const url = new URL("/api/database", target);
  const response = await fetch(
    url,
    input === undefined
      ? {}
      : {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-neoteric-request": "1",
            origin: url.origin,
          },
          body: JSON.stringify(input),
        },
  );
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || `HTTP ${response.status}`);
  return body;
}
let state = await databaseOperation();
async function command(name: string, args: unknown[], company = companyId) {
  state = await databaseOperation({
    command: name,
    args,
    companyId: company,
    revision: state.revision,
  });
  return state.result;
}
try {
  await command(
    "saveCompany",
    [
      {
        ...defaultCompany,
        id: companyId,
        code: companyId.slice(0, 30),
        name: "Database integration test",
      },
    ],
    "default",
  );
  const seed = defaultCatalog();
  await command("saveSupplier", [seed.suppliers[0]]);
  const item = {
    ...seed.items[0]!,
    supplierId: seed.suppliers[0]!.id,
    stock: 5,
    cost: 5,
    price: 10,
    wholesale: 8,
  };
  await command("saveItem", [item]);
  const customer = {
    id: "test-customer",
    code: "CUS-TEST",
    name: "Test buyer",
    contact: "",
    address: "",
    phone: "",
    email: "buyer@example.com",
    limit: 10000,
    creditDays: 30,
    opening: 0,
    openingDueDate: "",
    status: "Active",
    reminders: true,
    notes: "",
  };
  await command("saveCustomer", [customer]);
  await command("renameCategory", ["categories", item.category, "Test category", ""]);
  let snapshot = await databaseOperation();
  assert.equal(
    JSON.parse(snapshot.data[`neoteric-catalog-v1:${companyId}`]!).items[0].category,
    "Test category",
  );
  const invoice = {
    id: "test-invoice",
    paymentMethod: "Card",
    paymentReference: "TX-TEST",
    billDiscountType: "Amount",
    billDiscount: 5,
    orderType: "Online",
    shipping: {
      courier: "Test courier",
      barcode: "LK000123456",
      recipient: "Test recipient",
      phone: "0771234567",
      address: "42 Test Road, Colombo",
      parcels: 2,
    },
    number: "Assigned on save",
    customerId: customer.id,
    warehouse: item.warehouse,
    date: "2026-09-07",
    dueDate: "2026-09-07",
    status: "Draft",
    lines: [{ id: "line1", productId: item.id, quantity: 4, price: 10, discount: 0 }],
    tax: 0,
    paid: 5,
    notes: "",
  };
  const revision = state.revision;
  const competing = await Promise.allSettled(
    [invoice, { ...invoice, id: "competing-invoice" }].map((i) =>
      databaseOperation({ command: "saveInvoice", args: [i, true], companyId, revision }),
    ),
  );
  assert.equal(competing.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(competing.filter((r) => r.status === "rejected").length, 1);
  state = await databaseOperation();
  const saved = JSON.parse(state.data[`neoteric-invoices-v1:${companyId}`]!)[0];
  assert.equal(saved.billDiscount, 5);
  assert.equal(saved.paymentMethod, "Card");
  assert.equal(saved.paymentReference, "TX-TEST");
  assert.equal(saved.shipping.address, "42 Test Road, Colombo");
  await assert.rejects(
    () => command("saveInvoice", [{ ...invoice, id: "oversold", paid: 0 }, true]),
    /stock/i,
  );
  await command("updateFinalized", [saved.id, "payment", 10, "Cash"]);
  const [payments] = await pool.execute<RowDataPacket[]>(
    "SELECT SUM(amount) AS paid FROM payments WHERE company_id=?",
    [companyId],
  );
  assert.equal(Number(payments[0]!["paid"]), 15);
  const [methods] = await pool.execute<RowDataPacket[]>(
    "SELECT method FROM payments WHERE company_id=?",
    [companyId],
  );
  assert.deepEqual(new Set(methods.map((r) => r["method"])), new Set(["Card", "Cash"]));
  const receipt = {
    id: "test-grn",
    number: "Assigned on save",
    date: "2026-09-07",
    supplierId: item.supplierId,
    supplierInvoice: "TEST-RECEIPT",
    warehouse: item.warehouse,
    status: "Draft",
    notes: "",
    lines: [{ id: "grn-line", productId: item.id, quantity: 3, cost: 6 }],
  };
  await command("saveGoodsReceipt", [receipt, true]);
  await assert.rejects(() => command("saveGoodsReceipt", [receipt, true]), /posted/i);
  const [stock] = await pool.execute<RowDataPacket[]>(
    "SELECT available FROM stock_balances WHERE company_id=? AND item_id=?",
    [companyId, item.id],
  );
  assert.equal(Number(stock[0]!["available"]), 4);
  await command("recordSupplierPayment", [
    receipt.id,
    {
      id: "supplier-payment-1",
      date: "2026-09-07",
      amount: 8,
      method: "Bank Transfer",
      reference: "BANK-TEST",
    },
  ]);
  let refreshed = await databaseOperation();
  const supplierGrn = JSON.parse(refreshed.data[`neoteric-catalog-v1:${companyId}`]!).receipts.find(
    (entry: { id: string }) => entry.id === receipt.id,
  );
  assert.equal(supplierGrn.payments[0].amount, 8);
  assert.equal(supplierGrn.payments[0].method, "Bank Transfer");
  await assert.rejects(
    () =>
      command("recordSupplierPayment", [
        receipt.id,
        { id: "supplier-payment-2", date: "2026-09-07", amount: 11, method: "Cash", reference: "" },
      ]),
    /exceeds/,
  );
  await command("reviseInvoice", [
    {
      ...saved,
      lines: saved.lines.map((line: { quantity: number }) => ({ ...line, quantity: 5 })),
    },
  ]);
  refreshed = await databaseOperation();
  const revised = JSON.parse(refreshed.data[`neoteric-invoices-v1:${companyId}`]!)[0];
  assert.equal(revised.paid, 15);
  assert.equal(revised.lines[0].quantity, 5);
  assert.equal(revised.lines[0].unitCost, saved.lines[0].unitCost);
  const [ledgerAfterRevision] = await pool.execute<RowDataPacket[]>(
    "SELECT SUM(amount) AS paid FROM payments WHERE company_id=?",
    [companyId],
  );
  assert.equal(Number(ledgerAfterRevision[0]!["paid"]), 15);
  const [revisedStock] = await pool.execute<RowDataPacket[]>(
    "SELECT available FROM stock_balances WHERE company_id=? AND item_id=?",
    [companyId, item.id],
  );
  assert.equal(Number(revisedStock[0]!["available"]), 3);
  await command("recordReceipt", [
    saved.id,
    {
      id: "pending-test-cheque",
      date: "2026-09-09",
      amount: 5,
      method: "Cheque",
      reference: "TEST-CHQ-1",
      bank: "Test bank",
      chequeDate: "2026-09-09",
      status: "Pending",
    },
  ]);
  await command("changeCheque", [saved.id, "pending-test-cheque", "Cleared"]);
  await assert.rejects(
    () => command("changeCheque", [saved.id, "pending-test-cheque", "Cleared"]),
    /cannot move/,
  );
  await command("changeCheque", [saved.id, "pending-test-cheque", "Returned"]);
  const receiptSnapshot = await databaseOperation();
  const chequeInvoice = JSON.parse(receiptSnapshot.data[`neoteric-invoices-v1:${companyId}`]!)[0];
  assert.equal(chequeInvoice.paid, 15);
  assert.equal(
    chequeInvoice.receipts.find((entry: { id: string }) => entry.id === "pending-test-cheque")
      .status,
    "Returned",
  );
  const [chequeLedger] = await pool.execute<RowDataPacket[]>(
    "SELECT SUM(amount) AS paid FROM payments WHERE company_id=?",
    [companyId],
  );
  assert.equal(Number(chequeLedger[0]!["paid"]), 15);
  await command("bulkUpdateItems", [[{ code: item.code, changes: { price: 12, wholesale: 11 } }]]);
  const bulkSnapshot = await databaseOperation();
  assert.equal(
    JSON.parse(bulkSnapshot.data[`neoteric-catalog-v1:${companyId}`]!).items.find(
      (entry: { id: string }) => entry.id === item.id,
    ).price,
    12,
  );
  await assert.rejects(
    () =>
      command("bulkUpdateItems", [
        [
          { code: item.code, changes: { price: 1 } },
          { code: "UNKNOWN", changes: { price: 1 } },
        ],
      ]),
    /Unknown/,
  );
  const bulkRollback = await databaseOperation();
  assert.equal(
    JSON.parse(bulkRollback.data[`neoteric-catalog-v1:${companyId}`]!).items.find(
      (entry: { id: string }) => entry.id === item.id,
    ).price,
    12,
  );
  const before = state.revision;
  await assert.rejects(() =>
    command("saveCustomer", [{ ...customer, id: "different", code: customer.code }]),
  );
  snapshot = await databaseOperation();
  assert.equal(snapshot.revision, before);
  // Force a relational FK failure after a mutation; the company and revision must roll back.
  await assert.rejects(() =>
    command("logReminder", [
      "missing-customer",
      { to: "x@example.com", subject: "Test", body: "Test" },
    ]),
  );
  snapshot = await databaseOperation();
  assert.equal(snapshot.revision, before);
  assert.equal(JSON.parse(snapshot.data[`neoteric-reminders-v1:${companyId}`]!).length, 0);
  const denied = await handleDatabaseRequest(
    new Request("http://localhost:8080/api/database", {
      method: "POST",
      headers: { origin: "https://example.com", "content-type": "application/json" },
      body: "{}",
    }),
  );
  assert.equal(denied.status, 403);
  const ok = await handleDatabaseRequest(new Request("http://localhost:8080/api/database"));
  assert.equal(ok.status, 200);
  console.log(
    "PASS: relational saves/reloads, category rename, invoice concurrency, stock protection, GRN posting once, payment ledger, rollback and request-origin protection.",
  );
} finally {
  const db = await pool.getConnection();
  try {
    await db.beginTransaction();
    await db.query("SELECT revision FROM app_state WHERE id=1 FOR UPDATE");
    for (const table of [
      "payments",
      "invoice_items",
      "grn_items",
      "reminder_logs",
      "invoices",
      "grns",
      "items",
      "customers",
      "suppliers",
      "subcategories",
      "categories",
      "reference_values",
    ])
      await db.execute(`DELETE FROM ${table} WHERE company_id=?`, [companyId]);
    await db.execute("DELETE FROM companies WHERE id=?", [companyId]);
    await db.query("UPDATE app_state SET revision=revision+1 WHERE id=1");
    await db.commit();
  } catch (e) {
    await db.rollback();
    throw e;
  } finally {
    db.release();
    await pool.end();
  }
}
