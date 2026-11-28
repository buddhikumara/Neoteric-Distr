import type { Catalog } from "./catalog.ts";
import type { Invoice } from "./invoices.ts";

export type Movement = {
  itemId: string;
  code: string;
  name: string;
  warehouse: string;
  date: string;
  reference: string;
  kind: string;
  status: string;
  incoming: number;
  outgoing: number;
  balance: number;
};
export function itemMovements(
  catalog: Catalog,
  invoices: Invoice[],
  filters: {
    itemId?: string;
    warehouse?: string;
    from?: string;
    to?: string;
    includeInactive?: boolean;
  } = {},
): Movement[] {
  if (filters.from && filters.to && filters.from > filters.to)
    throw new Error("From date must be before or equal to To date.");
  return catalog.items
    .filter(
      (item) =>
        (!filters.itemId || item.id === filters.itemId) &&
        (!filters.warehouse || item.warehouse === filters.warehouse),
    )
    .flatMap((item) => {
      const entries: Movement[] = [];
      const base = { itemId: item.id, code: item.code, name: item.name, warehouse: item.warehouse };
      let received = 0;
      let returnedToSupplier = 0;
      for (const receipt of catalog.receipts) {
        if (receipt.status === "Posted")
          for (const entry of receipt.returns ?? []) {
            const outgoing = entry.lines
              .filter(
                (line) => receipt.lines.find((l) => l.id === line.lineId)?.productId === item.id,
              )
              .reduce((sum, line) => sum + line.quantity, 0);
            returnedToSupplier += outgoing;
            if (outgoing)
              entries.push({
                ...base,
                date: entry.date,
                reference: entry.number,
                kind: "GRN return",
                status: "Posted",
                incoming: 0,
                outgoing,
                balance: 0,
              });
          }
        const quantity = receipt.lines
          .filter((line) => line.productId === item.id)
          .reduce((sum, line) => sum + line.quantity, 0);
        if (!quantity) continue;
        const incoming = receipt.status === "Posted" ? quantity : 0;
        received += incoming;
        if (incoming || filters.includeInactive)
          entries.push({
            ...base,
            date: receipt.date,
            reference: receipt.number,
            kind: "Goods receipt",
            status: receipt.status,
            incoming,
            outgoing: 0,
            balance: 0,
          });
      }
      for (const invoice of invoices) {
        if (invoice.status === "Confirmed")
          for (const returned of invoice.returns ?? []) {
            const quantity = returned.lines
              .filter(
                (r) =>
                  r.restock !== false &&
                  invoice.lines.find((l) => l.id === r.lineId)?.productId === item.id,
              )
              .reduce((n, r) => n + r.quantity, 0);
            if (quantity)
              entries.push({
                ...base,
                date: returned.date,
                reference: `${invoice.number} / return`,
                kind: "Sales return",
                status: "Returned",
                incoming: quantity,
                outgoing: 0,
                balance: 0,
              });
            const damaged = returned.lines
              .filter(
                (r) =>
                  r.restock === false &&
                  invoice.lines.find((l) => l.id === r.lineId)?.productId === item.id,
              )
              .reduce((n, r) => n + r.quantity, 0);
            if (damaged)
              entries.push({
                ...base,
                date: returned.date,
                reference: `${invoice.number} / return`,
                kind: `Damaged return (${damaged}, not restocked)`,
                status: "Returned",
                incoming: 0,
                outgoing: 0,
                balance: 0,
              });
          }
        const quantity = invoice.lines
          .filter((line) => line.productId === item.id)
          .reduce((sum, line) => sum + line.quantity, 0);
        if (!quantity) continue;
        const outgoing = invoice.status === "Confirmed" ? quantity : 0;
        if (outgoing || filters.includeInactive)
          entries.push({
            ...base,
            date: invoice.date,
            reference: invoice.number,
            kind: invoice.source === "Order Collection" ? "Order / invoice" : "Invoice",
            status: invoice.status,
            incoming: 0,
            outgoing,
            balance: 0,
          });
      }
      entries.sort(
        (a, b) => a.date.localeCompare(b.date) || a.reference.localeCompare(b.reference),
      );
      let balance = item.stock - received + returnedToSupplier;
      for (const entry of entries.filter((e) => filters.from && e.date < filters.from))
        balance += entry.incoming - entry.outgoing;
      const result: Movement[] = [
        {
          ...base,
          date: filters.from || "",
          reference: "—",
          kind: filters.from ? "Brought forward" : "Opening stock",
          status: "Opening",
          incoming: 0,
          outgoing: 0,
          balance,
        },
      ];
      for (const entry of entries.filter(
        (e) => (!filters.from || e.date >= filters.from) && (!filters.to || e.date <= filters.to),
      )) {
        balance += entry.incoming - entry.outgoing;
        result.push({ ...entry, balance });
      }
      return result;
    });
}
