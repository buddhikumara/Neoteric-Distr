import { todayDate } from "./company.ts";
import { lineTotal, totals, netInvoiceLines, type Invoice } from "./invoices.ts";
import { grnReturnAmount, type Catalog, type GoodsReceipt, type GrnReturn } from "./catalog.ts";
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
    notes?: string | undefined;
  },
  catalog: Catalog,
) {
  const item = catalog.items.find((p) => p.id === line.productId);
  const name = line.productName ?? item?.name ?? line.productId;
  const code = line.productCode ?? item?.code ?? line.productId;
  const barcode = line.productBarcode ?? item?.barcode;
  return `${name}\n${code}${barcode ? ` | Barcode: ${barcode}` : ""}${line.notes ? `\nNote: ${line.notes}` : ""}`;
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
      ...(invoice.revisionRefunds?.length
        ? [
            `Revision cash refunds: ${cashText(invoice.revisionRefunds.reduce((sum, refund) => sum + refund.amount, 0))}`,
          ]
        : []),
      ...(invoice.returns?.length
        ? [
            `Adjusted for ${invoice.returns.length} sales return(s). Quantities below are retained quantities.`,
          ]
        : []),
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
    rows: netInvoiceLines(invoice).map((l, index) => [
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
export function loadingChecklistDocument(
  order: Invoice,
  catalog: Catalog,
  customer?: Customer,
): DocumentData {
  const party = order.customerSnapshot ?? customer;
  const lines = netInvoiceLines(order);
  return {
    title: "Warehouse Loading Checklist",
    number: order.number,
    date: order.date,
    status: order.status === "Void" ? "Cancelled - do not load" : order.status,
    partyTitle: "CUSTOMER / DELIVERY",
    party: [party?.name ?? "Customer", party?.address ?? "", party?.phone ?? ""].filter(Boolean),
    details: [
      `Warehouse: ${order.warehouse ?? "Main Warehouse"}`,
      "Loading date: __________________",
      "Vehicle / driver: __________________",
      ...(order.status === "Draft" ? ["Draft order - confirm availability before loading."] : []),
    ],
    columns: ["No.", "Item code / description", "Unit", "Ordered", "Loaded", "Check"],
    rows: lines.map((line, index) => {
      const item = catalog.items.find((item) => item.id === line.productId);
      return [
        index + 1,
        `${line.productCode ?? item?.code ?? line.productId}\n${line.productName ?? item?.name ?? ""}${line.notes ? `\nNote: ${line.notes}` : ""}`,
        item?.unit ?? "",
        line.quantity,
        "________",
        "[    ]",
      ];
    }),
    notes: [
      order.notes,
      "Record actual loaded quantities and tick each checked item. Note shortages or damage below.",
      "Shortages / remarks: _____________________________________________________",
      "______________________________________________________________________",
      "Loaded by / signature: __________________    Checked by / signature: __________________",
      "Driver / handover signature: __________________    Time: __________________",
    ]
      .filter(Boolean)
      .join("\n\n"),
  };
}

export function salesReturnDocument(
  invoice: Invoice,
  entry: NonNullable<Invoice["returns"]>[number],
): DocumentData {
  return {
    title: "Sales Return Note",
    number: entry.id,
    date: entry.date,
    partyTitle: "CUSTOMER",
    party: [invoice.customerSnapshot?.name ?? invoice.customerId],
    details: [
      `Original invoice: ${invoice.number}`,
      `Warehouse: ${invoice.warehouse ?? "Main Warehouse"}`,
    ],
    columns: ["Item", "Quantity", "Stock treatment"],
    rows: entry.lines.map((line) => {
      const source = invoice.lines.find((item) => item.id === line.lineId);
      return [
        source?.productName ?? source?.productId ?? line.lineId,
        line.quantity,
        line.restock === false ? "Damaged / not restocked" : "Restocked",
      ];
    }),
    summary: [
      ["Return credit", cashText(entry.credit)],
      ["Refund recorded", cashText(entry.refund)],
      ["Refund method", entry.refundMethod],
    ],
    notes: entry.reason,
  };
}

export function salesReturnsReport(
  invoices: Invoice[],
  customers: Customer[],
  from = "",
  to = "",
): DocumentData {
  const entries = invoices
    .filter((invoice) => invoice.status === "Confirmed")
    .flatMap((invoice) => (invoice.returns ?? []).map((entry) => ({ invoice, entry })))
    .filter(({ entry }) => (!from || entry.date >= from) && (!to || entry.date <= to))
    .sort(
      (a, b) =>
        a.entry.date.localeCompare(b.entry.date) ||
        a.invoice.number.localeCompare(b.invoice.number),
    );
  const document = reportDocument(
    "Sales returns",
    [
      "Date / return reference",
      "Invoice / customer",
      "Reason",
      "Returned qty",
      "Not restocked",
      "Credit",
      "Refund / method",
    ],
    entries.map(({ invoice, entry }) => [
      `${entry.date}\n${entry.id}`,
      `${invoice.number}\n${invoice.customerSnapshot?.name ?? customers.find((customer) => customer.id === invoice.customerId)?.name ?? invoice.customerId}`,
      entry.reason,
      entry.lines.reduce((sum, line) => sum + line.quantity, 0),
      entry.lines
        .filter((line) => line.restock === false)
        .reduce((sum, line) => sum + line.quantity, 0),
      cashText(entry.credit),
      `${cashText(entry.refund)}\n${entry.refundMethod}`,
    ]),
    [`Return dates: ${from || "Beginning"} to ${to || "Latest"}`],
    [
      ["Returns", String(entries.length)],
      ["Return credit", cashText(entries.reduce((sum, { entry }) => sum + entry.credit, 0))],
      ["Refunds recorded", cashText(entries.reduce((sum, { entry }) => sum + entry.refund, 0))],
    ],
  );
  document.notes =
    "Recorded returns on confirmed invoices, filtered by return date. Credits and refunds use the amounts saved with each return. Refunds are records only; this report does not transfer money.";
  return document;
}

export function grnReturnDocument(
  receipt: GoodsReceipt,
  entry: GrnReturn,
  catalog: Catalog,
): DocumentData {
  const original = receiptDocument(receipt, catalog);
  return {
    ...original,
    title: "GRN Return Note",
    number: entry.number,
    date: entry.date,
    details: [`Original GRN: ${receipt.number}`, ...(original.details ?? [])],
    rows: entry.lines.map((line) => {
      const source = receipt.lines.find((l) => l.id === line.lineId)!;
      return [
        itemLabel(source, catalog),
        line.quantity,
        cashText(source.cost),
        cashText(line.quantity * source.cost),
      ];
    }),
    summary: [
      ["Units returned", String(entry.lines.reduce((sum, l) => sum + l.quantity, 0))],
      ["Return total", cashText(grnReturnAmount(receipt, entry))],
    ],
    notes: entry.reason,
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
