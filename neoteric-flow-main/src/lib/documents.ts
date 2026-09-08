import { todayDate } from "./company.ts";
import { lineTotal, totals, type Invoice } from "./invoices.ts";
import type { Catalog, GoodsReceipt } from "./catalog.ts";
import type { Customer } from "./customers.ts";

export type DocumentData = {
  title: string;
  number: string;
  date: string;
  status?: string;
  partyTitle?: string;
  party?: string[];
  details?: string[];
  columns: string[];
  rows: (string | number)[][];
  summary?: [string, string][];
  notes?: string;
  landscape?: boolean;
  barcode?: string;
  packing?: { recipient: string; phone: string; address: string; courier: string; parcels: number };
};
export const cashText = (n: number) =>
  `LKR ${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
function itemLabel(
  line: {
    productId: string;
    productName?: string | undefined;
    productCode?: string | undefined;
    productBarcode?: string | undefined;
  },
  catalog: Catalog,
) {
  const item = catalog.items.find((p) => p.id === line.productId);
  const name = line.productName ?? item?.name ?? line.productId;
  const code = line.productCode ?? item?.code ?? line.productId;
  const barcode = line.productBarcode ?? item?.barcode;
  return `${name}\n${code}${barcode ? ` | Barcode: ${barcode}` : ""}`;
}
export function invoiceDocument(
  invoice: Invoice,
  catalog: Catalog,
  customer?: Customer,
): DocumentData {
  const c = invoice.customerSnapshot ?? customer;
  const t = totals(invoice);
  return {
    title: "Invoice",
    number: invoice.number,
    date: invoice.date,
    status: invoice.status,
    partyTitle: "INVOICE TO",
    party: [c?.name ?? "Customer", c?.address ?? "", c?.phone ?? "", c?.email ?? ""].filter(
      Boolean,
    ),
    details: [
      `Due date: ${invoice.dueDate}`,
      `Payment method: ${invoice.paymentMethod ?? "Not recorded"}`,
      ...(invoice.paymentReference ? [`Payment reference: ${invoice.paymentReference}`] : []),
      `Warehouse: ${invoice.warehouse ?? "Main Warehouse"}`,
      `Payment: ${t.balance === 0 ? "Paid" : invoice.paid > 0 ? "Part paid" : "Unpaid"}`,
      ...(invoice.orderType === "Online" && invoice.shipping
        ? [
            "Online order",
            `Courier: ${invoice.shipping.courier}`,
            `Tracking: ${invoice.shipping.barcode}`,
            `Deliver to: ${invoice.shipping.recipient}`,
            invoice.shipping.address,
            invoice.shipping.phone,
          ]
        : []),
    ],
    columns: ["No.", "Item / description", "Qty", "Unit price", "Disc. %", "Amount"],
    rows: invoice.lines.map((l, index) => [
      index + 1,
      itemLabel(l, catalog),
      l.quantity,
      cashText(l.price),
      l.discount,
      cashText(lineTotal(l)),
    ]),
    summary: [
      ["Subtotal", cashText(t.subtotal)],
      ["Item discounts", cashText(t.lineDiscount)],
      ["Bill discount", cashText(t.billDiscount)],
      [`Tax (${invoice.tax}%)`, cashText(t.tax)],
      ["Total", cashText(t.total)],
      ["Paid", cashText(invoice.paid)],
      [invoice.status === "Void" ? "Voided balance" : "Balance due", cashText(t.balance)],
    ],
    notes: invoice.notes,
  };
}
export function receiptDocument(receipt: GoodsReceipt, catalog: Catalog): DocumentData {
  const s = catalog.suppliers.find((s) => s.id === receipt.supplierId);
  return {
    title: "Goods Received Note",
    number: receipt.number,
    date: receipt.date,
    status: receipt.status,
    partyTitle: "SUPPLIER",
    party: [s?.name ?? receipt.supplierId, s?.address ?? "", s?.phone ?? ""],
    details: [`Supplier invoice: ${receipt.supplierInvoice}`, `Warehouse: ${receipt.warehouse}`],
    columns: ["Item / description", "Quantity", "Unit cost", "Amount"],
    rows: receipt.lines.map((l) => [
      itemLabel(l, catalog),
      l.quantity,
      cashText(l.cost),
      cashText(l.quantity * l.cost),
    ]),
    summary: [
      ["Units received", String(receipt.lines.reduce((n, l) => n + l.quantity, 0))],
      [
        "Receipt total",
        cashText(
          receipt.lines.reduce((n, l) => n + Math.round(l.quantity * l.cost * 100) / 100, 0),
        ),
      ],
    ],
    notes: receipt.notes,
  };
}
export function reportDocument(
  title: string,
  columns: string[],
  rows: (string | number)[][],
  details: string[] = [],
  summary: [string, string][] = [],
): DocumentData {
  return {
    title,
    number: `REPORT-${todayDate()}`,
    date: todayDate(),
    partyTitle: "REPORT SCOPE",
    party: details,
    details: [`Rows: ${rows.length}`, "Currency: LKR"],
    columns,
    rows,
    summary,
    landscape: columns.length > 6,
  };
}
