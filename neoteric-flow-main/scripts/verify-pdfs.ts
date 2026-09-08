import { buildPdf } from "../src/lib/pdf-renderer.ts";
import { mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { defaultCompany } from "../src/lib/company.ts";
import { defaultCatalog } from "../src/lib/catalog.ts";
import { seedCustomers } from "../src/lib/customers.ts";
import {
  invoiceDocument,
  receiptDocument,
  reportDocument,
  cashText,
} from "../src/lib/documents.ts";
import type { Invoice } from "../src/lib/invoices.ts";
const catalog = defaultCatalog();
catalog.items[0]!.barcode = "001234567890";
const company = {
  ...defaultCompany,
  address: "128 Union Place, Colombo 02, Sri Lanka",
  phone: "+94 11 245 8800",
  email: "accounts@example.com",
  taxNumber: "SAMPLE-001",
  terms:
    "Please quote the invoice number when making payment. Contact our accounts team if any details require clarification.",
};
const invoice: Invoice = {
  id: "sample",
  number: "INV-2026-00148",
  customerId: "CUS-001",
  date: "2026-09-07",
  dueDate: "2026-10-07",
  status: "Confirmed",
  lines: catalog.items
    .filter((p) => p.stock > 0)
    .map((p) => ({
      id: p.id,
      productId: p.id,
      productName: p.name,
      quantity: 2,
      price: p.price,
      discount: 5,
    })),
  tax: 8,
  paid: 10000,
  notes: "Delivery: Colombo Main.\nPlease verify quantities on receipt.",
};
const out = "output/pdf";
mkdirSync(out, { recursive: true });
const docs = [
  ["invoice-sample", invoiceDocument(invoice, catalog, seedCustomers[0])],
  [
    "grn-sample",
    receiptDocument(
      {
        id: "grn",
        number: "GRN-2026-00023",
        date: "2026-09-07",
        supplierId: "SUP-001",
        supplierInvoice: "SUP-77418",
        warehouse: "Main Warehouse",
        status: "Posted",
        notes: "Goods counted and received in good condition.",
        lines: catalog.items.map((p) => ({
          id: p.id,
          productId: p.id,
          quantity: 10,
          cost: p.cost,
        })),
      },
      catalog,
    ),
  ],
  [
    "stock-report-sample",
    reportDocument(
      "Stock Valuation",
      [
        "Code / item",
        "Warehouse",
        "Opening",
        "Received",
        "Sold",
        "Available",
        "Unit cost",
        "Value",
      ],
      catalog.items.map((p) => [
        `${p.code} / ${p.name}`,
        p.warehouse,
        p.stock,
        0,
        0,
        p.stock,
        cashText(p.cost),
        cashText(p.cost * p.stock),
      ]),
      ["As of 2026-09-07", "All warehouses"],
    ),
  ],
  [
    "multipage-invoice-sample",
    invoiceDocument(
      {
        ...invoice,
        lines: Array.from({ length: 65 }, (_, index) => ({
          ...invoice.lines[index % invoice.lines.length]!,
          id: String(index),
          productName: `${index + 1}. ${invoice.lines[index % invoice.lines.length]!.productName} - extended product description with specifications and warranty information`,
        })),
      },
      catalog,
      seedCustomers[0],
    ),
  ],
] as const;
for (const [name, data] of docs) {
  const pdf = buildPdf(company, data);
  writeFileSync(`${out}/${name}.pdf`, Buffer.from(pdf.output("arraybuffer")));
  console.log(`${name}: ${pdf.getNumberOfPages()} page(s)`);
}
if (existsSync("tmp/pdfs/test-logo.png")) {
  const branded = {
    ...company,
    name: "Aurora Distribution",
    color: "#6842a6",
    documentStyle: "Classic" as const,
    logo: `data:image/png;base64,${readFileSync("tmp/pdfs/test-logo.png").toString("base64")}`,
  };
  const pdf = buildPdf(branded, invoiceDocument(invoice, catalog, seedCustomers[0]));
  writeFileSync(`${out}/company-branding-sample.pdf`, Buffer.from(pdf.output("arraybuffer")));
  console.log(`company-branding-sample: ${pdf.getNumberOfPages()} page(s)`);
}
