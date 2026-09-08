import { totals, type Invoice } from "./invoices.ts";
const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
export function profitReport(invoices: Invoice[]) {
  const confirmed = invoices.filter((invoice) => invoice.status === "Confirmed");
  const grossSales = round(confirmed.reduce((sum, invoice) => sum + totals(invoice).subtotal, 0));
  const discounts = round(confirmed.reduce((sum, invoice) => sum + totals(invoice).discount, 0));
  const netSales = round(grossSales - discounts);
  const missingCosts = confirmed
    .flatMap((invoice) => invoice.lines)
    .filter((line) => line.unitCost === undefined).length;
  const cost = round(
    confirmed
      .flatMap((invoice) => invoice.lines)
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
