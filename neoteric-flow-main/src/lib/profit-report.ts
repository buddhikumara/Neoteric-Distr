import { totals, stockInvoiceLines, type Invoice } from "./invoices.ts";
import type { Item } from "./catalog.ts";
const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
export function pendingOrderProfitReport(invoices: Invoice[], items: Item[]) {
  // A calculation-only projection; never change or persist the source order status.
  const projected = invoices
    .filter((invoice) => invoice.status === "Draft" && invoice.source === "Order Collection")
    .map((invoice) => ({
      ...invoice,
      status: "Confirmed" as const,
      lines: invoice.lines.map((line) => ({
        ...line,
        unitCost: items.find((item) => item.id === line.productId)?.cost,
      })),
    }));
  return { summary: profitReport(projected), entries: invoiceProfitReport(projected) };
}
export function profitReport(invoices: Invoice[]) {
  const confirmed = invoices.filter((invoice) => invoice.status === "Confirmed");
  const grossSales = round(confirmed.reduce((sum, invoice) => sum + totals(invoice).subtotal, 0));
  const discounts = round(confirmed.reduce((sum, invoice) => sum + totals(invoice).discount, 0));
  const netSales = round(grossSales - discounts);
  const missingCosts = confirmed
    .flatMap(stockInvoiceLines)
    .filter((line) => line.quantity > 0 && line.unitCost === undefined).length;
  const cost = round(
    confirmed
      .flatMap(stockInvoiceLines)
      .reduce((sum, line) => sum + round(line.quantity * (line.unitCost ?? 0)), 0),
  );
  return {
    grossSales,
    discounts,
    netSales,
    cost: missingCosts ? null : cost,
    profit: missingCosts ? null : round(netSales - cost),
    missingCosts,
  };
}

export function invoiceProfitReport(invoices: Invoice[]) {
  return invoices
    .filter((invoice) => invoice.status === "Confirmed")
    .sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number))
    .map((invoice) => {
      const result = profitReport([invoice]);
      return {
        invoice,
        ...result,
        margin:
          result.profit === null || result.netSales === 0
            ? null
            : round((result.profit / result.netSales) * 100),
      };
    });
}
