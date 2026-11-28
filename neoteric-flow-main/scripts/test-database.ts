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
  await command("saveInvoice", [
    { ...invoice, id: "cancel-draft", paid: 0, source: "Order Collection" },
    false,
  ]);
  const cancelRequest = new Request("http://localhost:8080/api/database", {
    method: "POST",
    headers: {
      origin: "http://localhost:8080",
      "content-type": "application/json",
      "x-neoteric-request": "1",
    },
    body: JSON.stringify({
      command: "cancelOrder",
      args: ["cancel-draft", "Duplicate order"],
      companyId,
      revision: state.revision,
    }),
  });
  const cancelResponse = await handleDatabaseRequest(cancelRequest);
  const cancelBody = await cancelResponse.json();
  assert.equal(cancelResponse.status, 200, JSON.stringify(cancelBody));
  assert.equal(cancelBody.result.status, "Void");
  const afterCancel = await databaseOperation();
  const cancelled = JSON.parse(afterCancel.data[`neoteric-invoices-v1:${companyId}`]!).find(
    (entry: { id: string }) => entry.id === "cancel-draft",
  );
  assert.equal(cancelled.cancellation.reason, "Duplicate order");
  const stages: string[] = [];
  const confirmation = await handleDatabaseRequest(
    new Request("http://localhost:8080/api/database", {
      method: "POST",
      headers: {
        origin: "http://localhost:8080",
        "content-type": "application/json",
        "x-neoteric-request": "1",
      },
      body: JSON.stringify({
        command: "saveInvoice",
        companyId,
        revision: afterCancel.revision,
        args: [
          {
            ...invoice,
            id: "http-confirm",
            paid: 0,
            billDiscount: 0,
            lines: [{ ...invoice.lines[0], quantity: 1 }],
          },
          true,
        ],
      }),
    }),
    undefined,
    (stage) => stages.push(stage),
  );
  const confirmedBody = await confirmation.json();
  assert.equal(confirmation.status, 200, JSON.stringify(confirmedBody));
  assert.equal(confirmedBody.result.status, "Confirmed");
  assert.ok(stages.includes("committed") && stages.includes("response-ready"));
  assert.ok(
    !stages.includes("invoice-email"),
    "Disabled invoice email must not acquire another database connection",
  );
  state = await databaseOperation();
  const [beforeReturnStock] = await pool.execute<RowDataPacket[]>(
    "SELECT available FROM stock_balances WHERE company_id=? AND item_id=?",
    [companyId, item.id],
  );
  await command("recordSalesReturn", [
    saved.id,
    {
      id: "return-good",
      date: "2026-09-11",
      reason: "Sellable return",
      refundMethod: "Cash",
      lines: [{ lineId: "line1", quantity: 2, restock: true }],
    },
  ]);
  await command("recordSalesReturn", [
    saved.id,
    {
      id: "return-damaged",
      date: "2026-09-11",
      reason: "Damaged return",
      refundMethod: "Cash",
      lines: [{ lineId: "line1", quantity: 3, restock: false }],
    },
  ]);
  const [afterReturnStock] = await pool.execute<RowDataPacket[]>(
    "SELECT available FROM stock_balances WHERE company_id=? AND item_id=?",
    [companyId, item.id],
  );
  assert.equal(Number(afterReturnStock[0]!.available), Number(beforeReturnStock[0]!.available) + 2);
  const [refundLedger] = await pool.execute<RowDataPacket[]>(
    "SELECT SUM(amount) AS paid FROM payments WHERE company_id=? AND invoice_id=?",
    [companyId, saved.id],
  );
  assert.equal(Number(refundLedger[0]!.paid), 0);
  const returnedInvoice = JSON.parse(state.data[`neoteric-invoices-v1:${companyId}`]!).find(
    (i: { id: string }) => i.id === saved.id,
  );
  assert.equal(returnedInvoice.returns.length, 2);
  assert.equal(returnedInvoice.lines[0].quantity, 5);
  await assert.rejects(
    () =>
      command("recordSalesReturn", [
        saved.id,
        {
          id: "return-extra",
          date: "2026-09-11",
          reason: "Duplicate",
          refundMethod: "Cash",
          lines: [{ lineId: "line1", quantity: 1 }],
        },
      ]),
    /exceeds/,
  );
  await command("saveInvoice", [
    {
      ...invoice,
      id: "large-draft",
      paid: 0,
      lines: Array.from({ length: 205 }, (_, index) => ({
        ...invoice.lines[0],
        id: `batch-${index}`,
        quantity: 1,
      })),
    },
    false,
  ]);
  const [batchLines] = await pool.execute<RowDataPacket[]>(
    "SELECT position,quantity FROM invoice_items WHERE company_id=? AND document_id=? ORDER BY position",
    [companyId, "large-draft"],
  );
  assert.equal(batchLines.length, 205);
  assert.equal(batchLines[204]!.position, 204);
  await command("saveInvoice", [
    {
      ...invoice,
      id: "large-draft",
      paid: 0,
      lines: [{ ...invoice.lines[0], id: "replacement", quantity: 1 }],
    },
    false,
  ]);
  const [replacedLines] = await pool.execute<RowDataPacket[]>(
    "SELECT position FROM invoice_items WHERE company_id=? AND document_id=?",
    [companyId, "large-draft"],
  );
  assert.equal(replacedLines.length, 1);
  const grnReturn = {
    id: "grn-return",
    date: "2026-09-13",
    reason: "Supplier return",
    lines: [{ lineId: "grn-line", quantity: 1 }],
  };
  await command("recordGrnReturn", [receipt.id, grnReturn]);
  const reloadedReturn = await databaseOperation();
  const returnReceipt = JSON.parse(
    reloadedReturn.data[`neoteric-catalog-v1:${companyId}`]!,
  ).receipts.find((r: { id: string }) => r.id === receipt.id);
  assert.equal(returnReceipt.returns[0].number, "GRNR-2026-001");
  const [stockAfterGrnReturn] = await pool.execute<RowDataPacket[]>(
    "SELECT available FROM stock_balances WHERE company_id=? AND item_id=?",
    [companyId, item.id],
  );
  assert.equal(
    Number(stockAfterGrnReturn[0]!.available),
    Number(afterReturnStock[0]!.available) - 1,
  );
  await assert.rejects(() => command("recordGrnReturn", [receipt.id, grnReturn]), /already/);
  // Independent devices may submit new invoices from the same starting revision.
  const mobileRevision = state.revision;
  const mobileDraft = {
    ...invoice,
    id: "mobile-new",
    paid: 0,
    lines: [{ ...invoice.lines[0], quantity: 1 }],
  };
  const otherDraft = { ...mobileDraft, id: "browser-new" };
  const newDevices = await Promise.all([
    databaseOperation({
      command: "saveInvoice",
      args: [mobileDraft, false],
      companyId,
      revision: mobileRevision,
    }),
    databaseOperation({
      command: "saveInvoice",
      args: [otherDraft, false],
      companyId,
      revision: mobileRevision,
    }),
  ]);
  assert.notEqual(
    (newDevices[0].result as { number: string }).number,
    (newDevices[1].result as { number: string }).number,
  );
  await assert.rejects(
    () =>
      databaseOperation({
        command: "saveInvoice",
        args: [mobileDraft, false],
        companyId,
        revision: mobileRevision,
      }),
    /another session/,
  );
  state = await databaseOperation();
  const compactRequest = (id: string, revision: number) =>
    handleDatabaseRequest(
      new Request("http://localhost:8080/api/database", {
        method: "POST",
        headers: {
          origin: "http://localhost:8080",
          "content-type": "application/json",
          "x-neoteric-request": "1",
        },
        body: JSON.stringify({
          command: "saveInvoice",
          args: [{ ...mobileDraft, id }, false],
          companyId,
          revision,
          responseMode: "changes",
        }),
      }),
    );
  const compact = await compactRequest("compact-new", state.revision);
  assert.equal(compact.status, 200);
  const compactBody = await compact.json();
  assert.equal(compactBody.partial, true);
  assert.deepEqual(Object.keys(compactBody.data), [`neoteric-invoices-v1:${companyId}`]);
  const staleNew = await compactRequest("stale-compact-new", state.revision);
  const staleBody = await staleNew.json();
  assert.equal(staleNew.status, 200);
  assert.equal(
    staleBody.partial,
    false,
    "Stale devices receive a full snapshot, including other users' changes",
  );
  assert.ok(staleBody.data[`neoteric-catalog-v1:${companyId}`]);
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
