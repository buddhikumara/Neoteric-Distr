import assert from "node:assert/strict";
import { invoiceSchema } from "../src/lib/invoices.ts";
import { salesReturnsReport, salesReturnDocument } from "../src/lib/documents.ts";
import { buildPdf } from "../src/lib/pdf-renderer.ts";
import { defaultCompany } from "../src/lib/company.ts";

const invoice = invoiceSchema.parse({
  id: "invoice",
  number: "INV-001",
  customerId: "customer",
  date: "2026-01-01",
  dueDate: "2026-01-01",
  status: "Confirmed",
  tax: 0,
  paid: 0,
  notes: "",
  lines: [
    {
      id: "line",
      productId: "item",
      productName: "Test item",
      quantity: 10,
      price: 10,
      discount: 0,
    },
  ],
  returns: [
    {
      id: "return-1",
      date: "2026-09-23",
      reason: "Damaged",
      lines: [{ lineId: "line", quantity: 2, restock: false }],
      credit: 19.5,
      refund: 9.5,
      refundMethod: "Cash",
    },
    {
      id: "return-2",
      date: "2026-09-24",
      reason: "Unwanted",
      lines: [{ lineId: "line", quantity: 1 }],
      credit: 10,
      refund: 0,
      refundMethod: "Cash",
    },
  ],
});
const report = salesReturnsReport(
  [invoice, { ...invoice, status: "Void" }],
  [],
  "2026-09-23",
  "2026-09-23",
);
assert.equal(
  report.rows.length,
  1,
  "Filter by return date, including older invoices and excluding void invoices",
);
assert.equal(report.rows[0][3], 2);
assert.equal(report.rows[0][4], 2);
assert.equal(report.summary?.[1][1], "LKR 19.50");
assert.equal(report.summary?.[2][1], "LKR 9.50");
assert.equal(salesReturnsReport([invoice], [], "2026-10-01").rows.length, 0);
const note = salesReturnDocument(invoice, invoice.returns![0]);
assert.deepEqual(note.rows[0], ["Test item", 2, "Damaged / not restocked"]);
assert.equal(salesReturnDocument(invoice, invoice.returns![1]).rows[0][2], "Restocked");
for (const document of [report, note]) {
  assert.ok(buildPdf(defaultCompany, document).output("arraybuffer").byteLength > 1000);
}
console.log(
  "PASS: return-date filtering, recorded credits/refunds, stock treatment and report/note PDF generation.",
);
