import { mkdir, writeFile } from "node:fs/promises";
import { defaultCompany } from "../src/lib/company.ts";
import { defaultCatalog } from "../src/lib/catalog.ts";
import { seedCustomers } from "../src/lib/customers.ts";
import { dispatchDocuments } from "../src/lib/shipping-documents.ts";
import { buildPdf } from "../src/lib/pdf-renderer.ts";
import type { Invoice } from "../src/lib/invoices.ts";
import assert from "node:assert/strict";
const invoice: Invoice = {
  id: "sample",
  number: "INV-2026-00001",
  customerId: seedCustomers[0]!.id,
  date: "2026-09-08",
  dueDate: "2026-09-08",
  status: "Confirmed",
  warehouse: "Main Warehouse",
  lines: [
    { id: "1", productId: defaultCatalog().items[0]!.id, quantity: 2, price: 2650, discount: 0 },
  ],
  tax: 0,
  paid: 4770,
  paymentMethod: "Card",
  paymentReference: "POS-004271",
  billDiscountType: "Percent",
  billDiscount: 10,
  notes: "",
  orderType: "Online",
  shipping: {
    courier: "Example Courier",
    barcode: "LK000012345678",
    recipient: "Nimal Perera",
    phone: "+94 77 123 4567",
    address: "No. 125, Lake Road\nApartment 4B, Colombo 05\nSri Lanka",
    parcels: 2,
  },
};
await mkdir("output/pdf", { recursive: true });
for (const [name, data] of Object.entries(
  dispatchDocuments(invoice, defaultCatalog(), seedCustomers[0]),
)) {
  if (!data) continue;
  const pdf = buildPdf(defaultCompany, data);
  if (name === "stickers") {
    assert.equal(pdf.getNumberOfPages(), 2);
    assert.ok(Math.abs(pdf.internal.pageSize.getWidth() - 100) < 0.01);
  }
  await writeFile(`output/pdf/shipping-${name}-sample.pdf`, Buffer.from(pdf.output("arraybuffer")));
  console.log(`${name}: ${pdf.getNumberOfPages()} page(s)`);
}
