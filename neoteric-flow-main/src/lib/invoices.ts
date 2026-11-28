import { recordStore } from "./storage.ts";
import { z } from "zod";
import { readCatalog, type Item } from "./catalog.ts";

import { readCustomers } from "./customers.ts";
import { addDays, readCompany, scopedKey } from "./company.ts";
const amount = z
  .number()
  .finite()
  .min(0)
  .max(1e10)
  .refine(
    (n) => Math.abs(n * 100 - Math.round(n * 100)) < 0.0001,
    "Use at most two decimal places.",
  );
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v);
export const paymentMethods = [
  "Cash",
  "Card",
  "Credit",
  "Bank Transfer",
  "Cheque",
  "Online Payment",
  "Other",
] as const;
export const paymentMethodSchema = z.enum(paymentMethods);
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;
export const receiptEntrySchema = z.object({
  id: z.string().min(1).max(100),
  date,
  amount: amount.refine((value) => value > 0),
  method: paymentMethodSchema.refine((value) => value !== "Credit", "Select a payment method"),
  reference: z.string().trim().max(100),
  bank: z.string().trim().max(100),
  chequeDate: z.union([date, z.literal("")]),
  status: z.enum(["Posted", "Pending", "Cleared", "Returned"]),
});
export type ReceiptEntry = z.infer<typeof receiptEntrySchema>;
export const salesReturnInputSchema = z.object({
  id: z.string().min(1).max(100),
  date,
  reason: z.string().trim().min(1).max(500),
  lines: z
    .array(
      z.object({
        lineId: z.string().min(1),
        quantity: z.number().int().positive(),
        restock: z.boolean().optional(),
      }),
    )
    .min(1),
  refundMethod: z.enum(["Cash", "Card", "Bank Transfer", "Other"]),
});
const salesReturnSchema = salesReturnInputSchema.extend({ credit: amount, refund: amount });
export const invoiceSchema = z.object({
  allowNegativeStock: z.boolean().optional(),
  revisionRefunds: z
    .array(
      z.object({
        id: z.string().min(1),
        at: z.string(),
        amount: amount.refine((value) => value > 0),
        method: z.literal("Cash"),
        previousTotal: amount,
        revisedTotal: amount,
      }),
    )
    .optional(),
  returns: z.array(salesReturnSchema).optional(),
  receipts: z.array(receiptEntrySchema).optional(),
  id: z.string().min(1),
  number: z.string().min(1),
  customerId: z.string(),
  source: z.enum(["Order Collection"]).optional(),
  customerType: z.enum(["Retail", "Wholesale", "Reseller"]).optional(),
  warehouse: z.string().optional(),
  orderType: z.enum(["Standard", "Online"]).optional(),
  shipping: z
    .object({
      courier: z.string().trim().max(100),
      barcode: z
        .string()
        .trim()
        .max(40)
        .regex(
          /^[\x20-\x7E]*$/,
          "Use printable English letters, numbers and symbols for the barcode",
        ),
      recipient: z.string().trim().max(100),
      phone: z.string().trim().max(50),
      address: z.string().trim().max(500),
      parcels: z.number().int().min(1).max(100),
    })
    .optional(),
  customerSnapshot: z
    .object({ name: z.string(), address: z.string(), phone: z.string(), email: z.string() })
    .optional(),
  date,
  dueDate: date,
  status: z.enum(["Draft", "Confirmed", "Void"]),
  cancellation: z.object({ reason: z.string().trim().min(1).max(500), at: z.string() }).optional(),
  lines: z
    .array(
      z.object({
        id: z.string(),
        productId: z.string(),
        productName: z.string().optional(),
        productCode: z.string().optional(),
        productBarcode: z.string().optional(),
        notes: z.string().trim().max(500).optional(),
        unitCost: amount.optional(),
        quantity: z.number().finite().int().positive().max(1000000),
        price: amount,
        discount: z.number().finite().min(0).max(100),
      }),
    )
    .min(1),
  tax: z.number().finite().min(0).max(100),
  paid: amount,
  paymentMethod: paymentMethodSchema.optional(),
  paymentReference: z.string().trim().max(100).optional(),
  billDiscountType: z.enum(["Amount", "Percent"]).optional(),
  billDiscount: amount.optional(),
  notes: z.string().max(2000),
});
export type Invoice = z.infer<typeof invoiceSchema>;
export const storageKey = "neoteric-invoices-v1";
export const money = (n: number) =>
  new Intl.NumberFormat("en-LK", { style: "currency", currency: "LKR" }).format(n);
export const round = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export function lineTotal(line: Invoice["lines"][number]) {
  return round(
    round(line.quantity * line.price) - round((line.quantity * line.price * line.discount) / 100),
  );
}
export function totals(invoice: Invoice): {
  subtotal: number;
  discount: number;
  lineDiscount: number;
  billDiscount: number;
  tax: number;
  total: number;
  balance: number;
} {
  if (invoice.returns?.length) {
    const original = totals({ ...invoice, returns: [] });
    const lines = netInvoiceLines(invoice);
    const originalNet = invoice.lines.reduce((n, l) => n + lineTotal(l), 0);
    const retainedNet = lines.reduce((n, l) => n + lineTotal(l), 0);
    return totals({
      ...invoice,
      returns: [],
      lines,
      billDiscount:
        invoice.billDiscountType === "Percent"
          ? invoice.billDiscount
          : round(original.billDiscount * (originalNet ? retainedNet / originalNet : 0)),
    });
  }
  const subtotal = round(invoice.lines.reduce((sum, l) => sum + round(l.quantity * l.price), 0));
  const lineDiscount = round(
    invoice.lines.reduce((sum, l) => sum + round((l.quantity * l.price * l.discount) / 100), 0),
  );
  const billDiscount = round(
    invoice.billDiscountType === "Percent"
      ? ((subtotal - lineDiscount) * (invoice.billDiscount ?? 0)) / 100
      : (invoice.billDiscount ?? 0),
  );
  const discount = round(lineDiscount + billDiscount);
  const tax = round(((subtotal - discount) * invoice.tax) / 100);
  const total = round(subtotal - discount + tax);
  return {
    subtotal,
    discount,
    lineDiscount,
    billDiscount,
    tax,
    total,
    balance: round(total - invoice.paid),
  };
}
export function available(
  productId: string,
  invoices: Invoice[],
  products: Item[] = readCatalog().items,
) {
  return (
    (products.find((p) => p.id === productId)?.stock ?? 0) -
    invoices
      .filter((i) => i.status === "Confirmed")
      .flatMap(stockInvoiceLines)
      .filter((l) => l.productId === productId)
      .reduce((sum, l) => sum + l.quantity, 0)
  );
}
export function netInvoiceLines(invoice: Invoice): Invoice["lines"] {
  return invoice.lines.map((line) => ({
    ...line,
    quantity:
      line.quantity -
      (invoice.returns ?? [])
        .flatMap((r) => r.lines)
        .filter((r) => r.lineId === line.id)
        .reduce((n, r) => n + r.quantity, 0),
  }));
}
export function stockInvoiceLines(invoice: Invoice): Invoice["lines"] {
  return invoice.lines.map((line) => ({
    ...line,
    quantity:
      line.quantity -
      (invoice.returns ?? [])
        .flatMap((r) => r.lines)
        .filter((r) => r.lineId === line.id && r.restock !== false)
        .reduce((n, r) => n + r.quantity, 0),
  }));
}
export function recordSalesReturn(
  invoiceId: string,
  input: z.infer<typeof salesReturnInputSchema>,
) {
  const entry = salesReturnInputSchema.parse(input);
  const all = readInvoices();
  const invoice = all.find((i) => i.id === invoiceId);
  if (!invoice || invoice.status !== "Confirmed") throw new Error("Select a confirmed invoice.");
  if (invoice.returns?.some((r) => r.id === entry.id))
    throw new Error("This return was already recorded. Reload invoice history.");
  if (entry.date < invoice.date || entry.date < (invoice.returns?.at(-1)?.date ?? invoice.date))
    throw new Error("Return date cannot precede the sale or an earlier return.");
  if (
    invoice.receipts?.some(
      (r) => r.status === "Pending" || (r.method === "Cheque" && r.status !== "Returned"),
    )
  )
    throw new Error("Reconcile cheque receipts before recording a return.");
  if (new Set(entry.lines.map((l) => l.lineId)).size !== entry.lines.length)
    throw new Error("Select each invoice line only once.");
  const remaining = netInvoiceLines(invoice);
  for (const line of entry.lines) {
    const sold = remaining.find((l) => l.id === line.lineId);
    if (!sold || line.quantity > sold.quantity)
      throw new Error("Return quantity exceeds the remaining sold quantity.");
  }
  const before = totals(invoice);
  const saved = { ...entry, credit: 0, refund: 0 };
  invoice.returns = [...(invoice.returns ?? []), saved];
  const after = totals(invoice);
  saved.credit = round(before.total - after.total);
  saved.refund = round(Math.max(0, invoice.paid - after.total));
  invoice.paid = round(invoice.paid - saved.refund);
  recordStore.setItem(scopedKey(storageKey), JSON.stringify(all));
  return { invoiceId, ...saved };
}
export function validateInvoice(
  invoice: Invoice,
  invoices: Invoice[],
  confirm: boolean,
  revising = false,
) {
  const products = readCatalog().items;
  if (!invoiceSchema.safeParse(invoice).success)
    throw new Error("Check dates, positive whole quantities, prices, discounts and tax (0–100%).");
  const calculated = totals(invoice);
  if (
    (invoice.billDiscountType === "Percent" && (invoice.billDiscount ?? 0) > 100) ||
    calculated.billDiscount > round(calculated.subtotal - calculated.lineDiscount)
  )
    throw new Error("Bill discount cannot exceed the amount after item discounts or 100%.");
  const customer = readCustomers().find((c) => c.id === invoice.customerId);
  if (!customer) throw new Error("Select a customer.");
  if (invoice.dueDate < invoice.date)
    throw new Error("Due date cannot be before the invoice date.");
  if (invoice.lines.some((l) => !products.some((p) => p.id === l.productId)))
    throw new Error("Select a product for every line.");
  if (
    invoice.lines.some(
      (l) =>
        products.find((p) => p.id === l.productId)?.warehouse !==
        (invoice.warehouse ?? "Main Warehouse"),
    )
  )
    throw new Error("All invoice items must belong to the selected warehouse.");
  if (invoice.paid > totals(invoice).total)
    throw new Error("Payment cannot exceed the invoice total.");
  if (!confirm) return;
  if (!revising && invoice.paymentMethod === "Credit" && invoice.paid > 0)
    throw new Error(
      "For an upfront payment, choose the method used to receive it. Credit starts with zero paid.",
    );
  if (
    invoice.orderType === "Online" &&
    (!invoice.shipping?.courier ||
      !invoice.shipping.barcode ||
      !invoice.shipping.recipient ||
      !invoice.shipping.phone ||
      !invoice.shipping.address)
  )
    throw new Error(
      "Online orders require courier company, courier barcode, recipient name, phone and delivery address.",
    );
  if (customer.status !== "Active") throw new Error("This customer is inactive.");
  if (totals(invoice).balance > 0 && invoice.dueDate > addDays(invoice.date, customer.creditDays))
    throw new Error(`Due date exceeds the customer's ${customer.creditDays}-day credit term.`);
  if (invoice.lines.some((l) => products.find((p) => p.id === l.productId)?.status !== "Active"))
    throw new Error("Inactive items cannot be confirmed. Select an active product.");
  if (totals(invoice).total <= 0) throw new Error("Invoice total must be greater than zero.");
  const others = invoices.filter((i) => i.id !== invoice.id);
  for (const p of products) {
    const quantity = invoice.lines
      .filter((l) => l.productId === p.id)
      .reduce((sum, l) => sum + l.quantity, 0);
    if (quantity === 0) continue;
    if (quantity > available(p.id, others, products) && !invoice.allowNegativeStock)
      throw new Error(
        `Insufficient stock for ${p.code} — ${p.name}. Available: ${available(p.id, others, products)}. Required: ${quantity}.`,
      );
  }
  const balance = totals(invoice).balance;
  const outstanding =
    customer.opening +
    others
      .filter((i) => i.customerId === customer.id && i.status === "Confirmed")
      .reduce((sum, i) => sum + totals(i).balance, 0);
  if (balance > 0 && outstanding + balance > customer.limit)
    throw new Error(
      `Customer credit limit exceeded. Available credit: ${money(Math.max(0, customer.limit - outstanding))}.`,
    );
}
export function readInvoices(): Invoice[] {
  const raw = recordStore.getItem(scopedKey(storageKey));
  return raw ? z.array(invoiceSchema).parse(JSON.parse(raw)) : [];
}
export function saveInvoice(invoice: Invoice, confirm: boolean): Invoice {
  if (invoice.returns?.length) throw new Error("Use Sales returns to record returned goods.");
  const all = readInvoices();
  const existing = all.find((i) => i.id === invoice.id);
  if (existing && existing.status !== "Draft")
    throw new Error("This invoice is already finalized. Reopen it from the invoice list.");
  validateInvoice(invoice, all, confirm);
  const products = readCatalog().items;
  const customer = readCustomers().find((c) => c.id === invoice.customerId)!;
  const prefix = readCompany().invoicePrefix;
  const year = invoice.date.slice(0, 4);
  const sequence =
    Math.max(
      0,
      ...all
        .filter((i) => i.number.startsWith(`${prefix}-${year}-`))
        .map((i) => Number(i.number.split("-").at(-1)) || 0),
    ) + 1;
  const saved: Invoice = {
    ...invoice,
    receipts: existing?.receipts ?? [],
    customerSnapshot: {
      name: customer.name,
      address: customer.address,
      phone: customer.phone,
      email: customer.email,
    },
    lines: invoice.lines.map((line) => {
      const product = products.find((p) => p.id === line.productId)!;
      return {
        ...line,
        productName: product.name,
        productCode: product.code,
        productBarcode: product.barcode,
        unitCost: product.cost,
      };
    }),
    number: existing?.number ?? `${prefix}-${year}-${String(sequence).padStart(5, "0")}`,
    status: confirm ? "Confirmed" : "Draft",
  };
  if (confirm && saved.paid > 0)
    saved.receipts = [
      {
        id: crypto.randomUUID(),
        date: saved.date,
        amount: saved.paid,
        method:
          saved.paymentMethod && saved.paymentMethod !== "Credit" ? saved.paymentMethod : "Other",
        reference: saved.paymentReference ?? "",
        bank: "",
        chequeDate: "",
        status: saved.paymentMethod === "Cheque" ? "Cleared" : "Posted",
      },
    ];
  recordStore.setItem(
    scopedKey(storageKey),
    JSON.stringify([...all.filter((i) => i.id !== invoice.id), saved]),
  );
  return saved;
}
export function cancelOrder(id: string, reason: string): Invoice {
  const all = readInvoices();
  const order = all.find((entry) => entry.id === id);
  if (order?.returns?.length) throw new Error("Invoices with returns cannot be cancelled.");
  if (!order || order.status === "Void") throw new Error("Order is missing or already cancelled.");
  const cancellation = invoiceSchema.shape.cancellation
    .unwrap()
    .parse({ reason, at: new Date().toISOString() });
  if (order.paid > 0 || order.receipts?.some((receipt) => receipt.status === "Pending"))
    throw new Error("Orders with payments or pending cheques cannot be cancelled.");
  order.status = "Void";
  order.cancellation = cancellation;
  recordStore.setItem(scopedKey(storageKey), JSON.stringify(all));
  return order;
}

export function updateFinalized(
  id: string,
  action: "payment" | "void",
  payment = 0,
  method?: PaymentMethod,
) {
  if (method && (!paymentMethodSchema.safeParse(method).success || method === "Credit"))
    throw new Error("Select a received payment method, such as Cash or Card.");
  const all = readInvoices();
  const invoice = all.find((i) => i.id === id);
  if (!invoice || invoice.status !== "Confirmed")
    throw new Error("Only confirmed invoices can be updated.");
  if (action === "void") {
    if (invoice.returns?.length) throw new Error("Invoices with returns cannot be voided.");
    if (invoice.paid > 0 || invoice.receipts?.some((receipt) => receipt.status === "Pending"))
      throw new Error("Invoices with payments or pending cheques cannot be voided.");
    invoice.status = "Void";
  } else {
    if (
      !Number.isFinite(payment) ||
      payment <= 0 ||
      round(payment) !== payment ||
      payment > totals(invoice).balance
    )
      throw new Error(
        "Enter a payment greater than zero, within the balance, with at most two decimals.",
      );
    invoice.paid = round(invoice.paid + payment);
    invoice.receipts = [
      ...(invoice.receipts ?? []),
      {
        id: crypto.randomUUID(),
        date: new Date().toISOString().slice(0, 10),
        amount: payment,
        method: method ?? "Other",
        reference: "",
        bank: "",
        chequeDate: "",
        status: method === "Cheque" ? "Cleared" : "Posted",
      },
    ];
  }
  recordStore.setItem(scopedKey(storageKey), JSON.stringify(all));
  return invoice;
}

export function reviseInvoice(input: Invoice, cashRefund = 0): Invoice {
  amount.parse(cashRefund);
  const all = readInvoices();
  const original = all.find((invoice) => invoice.id === input.id);
  if (original?.returns?.length || input.returns?.length)
    throw new Error(
      "Invoices with returns cannot be revised. Their return history must be preserved.",
    );
  if (!original || original.status !== "Confirmed")
    throw new Error("Only confirmed invoices can be revised.");
  const next = {
    ...input,
    paid: original.paid,
    paymentMethod: original.paymentMethod,
    status: "Confirmed" as const,
  };
  const refundDue = round(Math.max(0, original.paid - totals(next).total));
  if (cashRefund > 0 && cashRefund !== refundDue)
    throw new Error("Cash refund must equal the overpayment on the revised invoice.");
  next.paid = round(original.paid - cashRefund);
  validateInvoice(next, all, true, true);
  const pendingCheques = (original.receipts ?? [])
    .filter((receipt) => receipt.status === "Pending")
    .reduce((sum, receipt) => sum + receipt.amount, 0);
  if (totals(next).balance < pendingCheques)
    throw new Error(
      "Revised balance cannot be below pending cheques. Return the pending cheque first.",
    );
  const products = readCatalog().items;
  const saved: Invoice = {
    ...next,
    revisionRefunds: [
      ...(original.revisionRefunds ?? []),
      ...(cashRefund > 0
        ? [
            {
              id: crypto.randomUUID(),
              at: new Date().toISOString(),
              amount: cashRefund,
              method: "Cash" as const,
              previousTotal: totals(original).total,
              revisedTotal: totals(next).total,
            },
          ]
        : []),
    ],
    receipts: original.receipts ?? [],
    number: original.number,
    customerId: original.customerId,
    date: original.date,
    customerSnapshot: original.customerSnapshot,
    lines: next.lines.map((line) => {
      const previous = original.lines.find(
        (entry) => entry.id === line.id && entry.productId === line.productId,
      );
      const product = products.find((entry) => entry.id === line.productId)!;
      return {
        ...line,
        productName: previous?.productName ?? product.name,
        productCode: previous?.productCode ?? product.code,
        productBarcode: previous?.productBarcode ?? product.barcode,
        unitCost: previous?.unitCost ?? product.cost,
      };
    }),
  };
  if (input.customerId !== original.customerId || input.date !== original.date)
    throw new Error("Keep the original customer and invoice date when revising items.");
  recordStore.setItem(
    scopedKey(storageKey),
    JSON.stringify(all.map((invoice) => (invoice.id === saved.id ? saved : invoice))),
  );
  return saved;
}

export function recordReceipt(invoiceId: string, input: ReceiptEntry) {
  const receipt = receiptEntrySchema.parse(input);
  const all = readInvoices();
  const invoice = all.find((entry) => entry.id === invoiceId);
  if (!invoice || invoice.status !== "Confirmed") throw new Error("Select a confirmed invoice.");
  if (all.some((entry) => entry.receipts?.some((existing) => existing.id === receipt.id)))
    throw new Error("Receipt already recorded.");
  if (receipt.date < invoice.date) throw new Error("Receipt date cannot precede invoice date.");
  const cheque = receipt.method === "Cheque";
  if (cheque && (!receipt.reference || !receipt.bank || !receipt.chequeDate))
    throw new Error("Enter cheque number, bank and cheque date.");
  if (
    cheque &&
    all.some((entry) =>
      entry.receipts?.some(
        (existing) =>
          existing.method === "Cheque" &&
          existing.reference.toLowerCase() === receipt.reference.toLowerCase() &&
          existing.bank.toLowerCase() === receipt.bank.toLowerCase(),
      ),
    )
  )
    throw new Error("Cheque number already recorded for this bank.");
  const pending = (invoice.receipts ?? [])
    .filter((entry) => entry.status === "Pending")
    .reduce((sum, entry) => sum + entry.amount, 0);
  if (receipt.amount > round(totals(invoice).balance - pending))
    throw new Error("Amount exceeds outstanding balance after pending cheques.");
  const saved: ReceiptEntry = { ...receipt, status: cheque ? "Pending" : "Posted" };
  invoice.receipts = [...(invoice.receipts ?? []), saved];
  if (!cheque) invoice.paid = round(invoice.paid + receipt.amount);
  recordStore.setItem(scopedKey(storageKey), JSON.stringify(all));
  return { invoiceId, amountDelta: cheque ? 0 : receipt.amount, method: receipt.method };
}
export function changeCheque(invoiceId: string, receiptId: string, status: "Cleared" | "Returned") {
  const all = readInvoices();
  const invoice = all.find((entry) => entry.id === invoiceId);
  const cheque = invoice?.receipts?.find((entry) => entry.id === receiptId);
  if (!invoice || invoice.status !== "Confirmed" || !cheque || cheque.method !== "Cheque")
    throw new Error("Select a cheque on a confirmed invoice.");
  if (cheque.status !== "Pending" && !(cheque.status === "Cleared" && status === "Returned"))
    throw new Error("This cheque cannot move to that status.");
  const delta =
    status === "Cleared" ? cheque.amount : cheque.status === "Cleared" ? -cheque.amount : 0;
  if (delta > totals(invoice).balance)
    throw new Error("Cheque exceeds the remaining invoice balance.");
  if (invoice.paid + delta < 0)
    throw new Error("Recorded payments are inconsistent; cheque cannot be reversed.");
  cheque.status = status;
  invoice.paid = round(invoice.paid + delta);
  recordStore.setItem(scopedKey(storageKey), JSON.stringify(all));
  return { invoiceId, amountDelta: delta, method: "Cheque" };
}
