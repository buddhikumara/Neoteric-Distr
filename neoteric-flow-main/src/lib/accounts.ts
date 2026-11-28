import { recordStore } from "./storage.ts";
import type { Customer } from "./customers.ts";
import { totals, round, stockInvoiceLines, type Invoice } from "./invoices.ts";
import { scopedKey, todayDate, type Company } from "./company.ts";
import type { Catalog } from "./catalog.ts";
import { z } from "zod";

export function customerBalance(customer: Customer, invoices: Invoice[], date = todayDate()) {
  const sales = invoices.filter((i) => i.customerId === customer.id && i.status === "Confirmed");
  const overdueInvoices = sales.filter((i) => i.dueDate < date && totals(i).balance > 0);
  const outstanding = round(
    customer.opening + sales.reduce((sum, i) => sum + totals(i).balance, 0),
  );
  const openingOverdue =
    customer.openingDueDate && customer.openingDueDate < date ? customer.opening : 0;
  const overdue = round(
    openingOverdue + overdueInvoices.reduce((sum, i) => sum + totals(i).balance, 0),
  );
  return {
    sales,
    overdueInvoices,
    outstanding,
    overdue,
    openingOverdue,
    availableCredit: Math.max(0, round(customer.limit - outstanding)),
  };
}
export function stockSummary(catalog: Catalog, invoices: Invoice[]) {
  return catalog.items.map((item) => {
    const received = catalog.receipts
      .filter((r) => r.status === "Posted")
      .flatMap((r) => r.lines)
      .filter((l) => l.productId === item.id)
      .reduce((n, l) => n + l.quantity, 0);
    const sold = invoices
      .filter((i) => i.status === "Confirmed")
      .flatMap(stockInvoiceLines)
      .filter((l) => l.productId === item.id)
      .reduce((n, l) => n + l.quantity, 0);
    const opening = item.stock - received;
    const available = opening + received - sold;
    return { item, opening, received, sold, available, value: round(available * item.cost) };
  });
}
export function reminderDraft(
  customer: Customer,
  invoices: Invoice[],
  company: Company,
  date = todayDate(),
) {
  if (!customer.email) throw new Error("Add a customer email address before preparing a reminder.");
  if (!customer.reminders) throw new Error("Reminders are disabled for this customer.");
  const balance = customerBalance(customer, invoices, date);
  if (balance.overdue <= 0) throw new Error("This customer has no overdue balance.");
  const lines = balance.overdueInvoices.map(
    (i) => `${i.number} | Due ${i.dueDate} | LKR ${totals(i).balance.toFixed(2)}`,
  );
  if (balance.openingOverdue)
    lines.unshift(
      `Opening balance | Due ${customer.openingDueDate} | LKR ${balance.openingOverdue.toFixed(2)}`,
    );
  const values: Record<string, string> = {
    customer: customer.name,
    company: company.name,
    amount: `LKR ${balance.overdue.toFixed(2)}`,
    invoices: lines.join("\n"),
  };
  const fill = (template: string) =>
    template.replace(
      /\{(customer|company|amount|invoices)\}/g,
      (_, key: string) => values[key] ?? "",
    );
  return {
    to: customer.email,
    subject: fill(company.reminderSubject),
    body: fill(company.reminderMessage),
  };
}
export const logSchema = z.object({
  id: z.string(),
  customerId: z.string(),
  date: z.string(),
  to: z.string(),
  subject: z.string(),
  body: z.string(),
  status: z.literal("Draft prepared"),
});
export function readReminderLog() {
  const raw = recordStore.getItem(scopedKey("neoteric-reminders-v1"));
  return raw ? z.array(logSchema).parse(JSON.parse(raw)) : [];
}
export function logReminder(
  customerId: string,
  draft: { to: string; subject: string; body: string },
) {
  const log = readReminderLog();
  log.push({
    id: crypto.randomUUID(),
    customerId,
    date: new Date().toISOString(),
    ...draft,
    status: "Draft prepared",
  });
  recordStore.setItem(scopedKey("neoteric-reminders-v1"), JSON.stringify(log));
}
