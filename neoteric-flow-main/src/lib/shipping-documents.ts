import { totals, type Invoice } from "./invoices.ts";
import type { Customer } from "./customers.ts";
import type { Catalog } from "./catalog.ts";
import { invoiceDocument, cashText, type DocumentData } from "./documents.ts";
export function dispatchDocuments(invoice: Invoice, catalog: Catalog, customer?: Customer) {
  const bill = invoiceDocument(invoice, catalog, customer);
  const contact = invoice.customerSnapshot ?? customer;
  const shipping = invoice.orderType === "Online" ? invoice.shipping : undefined;
  const packing = {
    recipient: shipping?.recipient ?? contact?.name ?? "Customer",
    phone: shipping?.phone ?? contact?.phone ?? "",
    address: shipping?.address ?? contact?.address ?? "",
    courier: shipping?.courier ?? "Company delivery",
    parcels: shipping?.parcels ?? 1,
  };
  const delivery: DocumentData = {
    title: "Delivery Note",
    number: invoice.number,
    date: invoice.date,
    status: invoice.status,
    partyTitle: "DELIVERY TO",
    party: [packing.recipient, packing.address, packing.phone],
    details: [
      `Warehouse: ${invoice.warehouse ?? "Main Warehouse"}`,
      `Courier: ${packing.courier}`,
      `Parcels: ${packing.parcels}`,
      ...(shipping ? [`Courier barcode: ${shipping.barcode}`] : []),
    ],
    columns: ["No.", "Item / description", "Quantity"],
    rows: bill.rows.map((row) => [row[0]!, row[1]!, row[2]!]),
    summary: [["Total units", String(invoice.lines.reduce((sum, l) => sum + l.quantity, 0))]],
    notes:
      "Received by: ____________________\nSignature: ____________________    Date: ____________________",
  };
  const stickers: DocumentData = { ...delivery, title: "Packing Stickers", packing };
  const bag: DocumentData | undefined = shipping
    ? {
        ...delivery,
        title: "Courier Bag Receipt",
        barcode: shipping.barcode,
        details: [
          `Courier: ${shipping.courier}`,
          `Parcels: ${shipping.parcels}`,
          `Invoice: ${invoice.number}`,
        ],
        summary: [
          ["Invoice total", cashText(totals(invoice).total)],
          ["Amount paid", cashText(invoice.paid)],
          ["Invoice balance", cashText(totals(invoice).balance)],
        ],
        notes:
          "Courier handover acknowledgement\nHanded over by: ____________________\nCollected by: ____________________\nDate / time: ____________________    Signature: ____________________",
      }
    : undefined;
  return { invoice: bill, delivery, stickers, bag };
}
