import { useFeedback } from "@/hooks/use-feedback";
import { useState } from "react";
import { readInvoices, totals, money } from "@/lib/invoices";
import { readCustomers } from "@/lib/customers";
import { readCatalog } from "@/lib/catalog";
import { available } from "@/lib/invoices";
import { Action, control } from "./CatalogUi";
import { connectDatabase } from "@/lib/database-client";
import { useAuth } from "@/hooks/use-auth";

export function MobileWorkspace({
  go,
}: {
  go: (page: "invoices" | "new-invoice" | "customers" | "collection-orders") => void;
}) {
  const user = useAuth();
  const [query, setQuery] = useState("");
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useFeedback(error);
  const invoices = readInvoices();
  const customers = readCustomers();
  const items = readCatalog().items.filter(
    (item) =>
      item.status === "Active" &&
      `${item.name} ${item.code} ${item.barcode}`.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <div className="mx-auto max-w-3xl space-y-4" data-version={version}>
      <div>
        <h1 className="text-2xl font-extrabold">Mobile sales</h1>
        <p className="text-sm text-muted-foreground">
          View items and collect orders online. Save an invoice as a draft to record an order;
          confirm it when ready to sell.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {user.role !== "viewer" && (
          <Action onClick={() => go("collection-orders")}>New order</Action>
        )}
        <Action secondary onClick={() => go("invoices")}>
          Orders & invoices
        </Action>
        {user.role !== "viewer" && <Action onClick={() => go("new-invoice")}>New invoice</Action>}
        <Action secondary onClick={() => go("customers")}>
          Customers & balances
        </Action>
        <Action
          secondary
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              await connectDatabase();
              setVersion((value) => value + 1);
            } catch {
              setError("Unable to refresh. Check your internet connection and try again.");
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Refreshing..." : "Refresh"}
        </Action>
      </div>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">Draft orders</p>
          <strong className="text-xl">
            {invoices.filter((invoice) => invoice.status === "Draft").length}
          </strong>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">Invoice outstanding</p>
          <strong className="text-xl">
            {money(
              invoices
                .filter((invoice) => invoice.status === "Confirmed")
                .reduce((sum, invoice) => sum + totals(invoice).balance, 0),
            )}
          </strong>
        </div>
      </div>
      <label className="block space-y-2 text-sm font-bold">
        Find items
        <input
          className={control}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Name, code or barcode"
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        {items.map((item) => (
          <article key={item.id} className="rounded-xl border bg-card p-4">
            <h2 className="font-bold">{item.name}</h2>
            <p className="text-xs text-muted-foreground">
              {item.code} / {item.warehouse}
            </p>
            <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
              <dt>Retail</dt>
              <dd>{money(item.price)}</dd>
              <dt>Wholesale</dt>
              <dd>{money(item.wholesale)}</dd>
              <dt>Reseller</dt>
              <dd>{money(item.reseller)}</dd>
              <dt>Available</dt>
              <dd>
                {available(item.id, invoices, readCatalog().items)} {item.unit}
              </dd>
            </dl>
          </article>
        ))}
      </div>
      {!items.length && <p className="text-sm text-muted-foreground">No matching items.</p>}
      <p className="text-xs text-muted-foreground">
        {customers.length} customers in this company. Internet access is required to save orders and
        payments.
      </p>
    </div>
  );
}
