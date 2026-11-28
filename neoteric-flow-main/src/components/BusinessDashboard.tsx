import { useEffect, useState } from "react";
import { readCatalog } from "@/lib/catalog";
import { readCustomers } from "@/lib/customers";
import { readInvoices, totals, money } from "@/lib/invoices";
import { customerBalance, stockSummary } from "@/lib/accounts";
import { todayDate } from "@/lib/company";
import { Action, Feedback, Panel } from "./CatalogUi";
import { connectDatabase } from "@/lib/database-client";

export function BusinessDashboard({
  go,
}: {
  go: (
    page:
      | "new-invoice"
      | "customers"
      | "overdue"
      | "stock"
      | "reports"
      | "new-grn"
      | "add-item"
      | "sales-returns"
      | "invoices"
      | "grns"
      | "collection-orders",
  ) => void;
}) {
  const [data, setData] = useState<{
    catalog: ReturnType<typeof readCatalog>;
    customers: ReturnType<typeof readCustomers>;
    invoices: ReturnType<typeof readInvoices>;
  } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    try {
      setData({ catalog: readCatalog(), customers: readCustomers(), invoices: readInvoices() });
    } catch {
      setError("Dashboard records could not be loaded.");
    }
  }, []);
  if (!data)
    return (
      <>
        <Feedback error={error} notice="" />
        {!error && <p>Loading dashboard…</p>}
      </>
    );
  const confirmed = data.invoices.filter((i) => i.status === "Confirmed");
  const accounts = data.customers.map((c) => ({ c, b: customerBalance(c, data.invoices) }));
  const stock = stockSummary(data.catalog, data.invoices);
  return (
    <div className="space-y-5">
      <Feedback error={error} notice="" />
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Current company activity and balances as of {todayDate()}.
          </p>
        </div>
        <div className="flex gap-2">
          <Action
            secondary
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                await connectDatabase();
                setData({
                  catalog: readCatalog(),
                  customers: readCustomers(),
                  invoices: readInvoices(),
                });
              } catch (e) {
                setError(e instanceof Error ? e.message : "Refresh failed.");
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Refreshing…" : "Refresh"}
          </Action>
          <Action onClick={() => go("new-invoice")}>New Invoice</Action>
        </div>
      </header>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {[
          [
            "Today's sales",
            money(
              confirmed
                .filter((i) => i.date === todayDate())
                .reduce((n, i) => n + totals(i).total, 0),
            ),
          ],
          ["Customer outstanding", money(accounts.reduce((n, { b }) => n + b.outstanding, 0))],
          ["Overdue payments", money(accounts.reduce((n, { b }) => n + b.overdue, 0))],
          ["Stock value", money(stock.reduce((n, s) => n + s.value, 0))],
          ["Low / out of stock", String(stock.filter((s) => s.available <= s.item.reorder).length)],
          [
            "Posted GRNs",
            String(data.catalog.receipts.filter((r) => r.status === "Posted").length),
          ],
        ].map(([label, value], index) => (
          <button
            key={label}
            onClick={() =>
              go((["invoices", "customers", "overdue", "stock", "stock", "grns"] as const)[index]!)
            }
            className="rounded-xl border bg-card p-5 text-left shadow-sm transition hover:border-primary focus-visible:ring-2 focus-visible:ring-primary"
          >
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="text-2xl font-extrabold">{value}</p>
            <span className="mt-2 block text-xs text-primary">View details</span>
          </button>
        ))}
      </div>
      <Panel title="Quick actions">
        <div className="flex flex-wrap gap-3">
          <Action onClick={() => go("add-item")}>Add item</Action>
          <Action onClick={() => go("sales-returns")}>Return sold items</Action>
          <Action onClick={() => go("collection-orders")}>Collect order</Action>
          <Action secondary onClick={() => go("new-grn")}>
            Receive stock
          </Action>
          <Action secondary onClick={() => go("customers")}>
            Customer accounts
          </Action>
          <Action secondary onClick={() => go("overdue")}>
            Overdue reminders
          </Action>
          <Action secondary onClick={() => go("stock")}>
            Stock calculation
          </Action>
          <Action secondary onClick={() => go("reports")}>
            Reports & PDFs
          </Action>
        </div>
      </Panel>
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Recent confirmed invoices">
          {confirmed
            .slice(-5)
            .reverse()
            .map((i) => (
              <button
                key={i.id}
                onClick={() => go("invoices")}
                className="flex w-full justify-between border-b border-border py-3 text-left text-sm hover:bg-muted"
              >
                <div>
                  <strong>{i.number}</strong>
                  <p className="text-xs text-muted-foreground">
                    {i.customerSnapshot?.name ??
                      data.customers.find((c) => c.id === i.customerId)?.name}
                  </p>
                </div>
                <span>{money(totals(i).total)}</span>
              </button>
            ))}
          {!confirmed.length && (
            <p className="text-sm text-muted-foreground">No confirmed invoices yet.</p>
          )}
        </Panel>
        <Panel title="Overdue customers">
          {accounts
            .filter(({ b }) => b.overdue > 0)
            .map(({ c, b }) => (
              <button
                key={c.id}
                onClick={() => go("overdue")}
                className="flex w-full justify-between border-b border-border py-3 text-left text-sm hover:bg-muted"
              >
                <strong>{c.name}</strong>
                <span className="text-destructive">{money(b.overdue)}</span>
              </button>
            ))}
          {!accounts.some(({ b }) => b.overdue > 0) && (
            <p className="text-sm text-muted-foreground">
              No overdue balances with recorded due dates.
            </p>
          )}
        </Panel>
      </div>
    </div>
  );
}
