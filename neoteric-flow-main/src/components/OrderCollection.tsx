import { useState } from "react";
import { readCatalog } from "@/lib/catalog";
import { readCustomers } from "@/lib/customers";
import { readInvoices, totals, money, type Invoice } from "@/lib/invoices";
import { addDays, todayDate, readCompany } from "@/lib/company";
import { addInvoiceItem, changeInvoiceCustomerType } from "@/lib/item-picker";
import { saveInvoice } from "@/lib/database-client";
import { useAuth } from "@/hooks/use-auth";
import { ItemPicker } from "./ItemPicker";
import { Action, Panel, SelectField, TextField, control } from "./CatalogUi";

export function OrderCollection() {
  const user = useAuth();
  const [current, setCurrent] = useState<Invoice | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const catalog = readCatalog();
  const customers = readCustomers();
  const records = readInvoices();
  const writable = user.role !== "viewer";
  const orders = records.filter(
    (invoice) =>
      invoice.source === "Order Collection" &&
      `${invoice.number} ${customers.find((customer) => customer.id === invoice.customerId)?.name ?? ""}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const run = (action: () => void) => {
    setError("");
    try {
      action();
    } catch (exception) {
      setError(exception instanceof Error ? exception.message : "Unable to update order.");
    }
  };
  const save = async (confirm: boolean) => {
    if (!current || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const saved = await saveInvoice(current, confirm);
      setCurrent(null);
      setNotice(
        confirm
          ? `${saved.number} confirmed. Open Invoices to print or record payment.`
          : `Order ${saved.number} saved. Stock is reduced only when the invoice is confirmed.`,
      );
    } catch (exception) {
      setError(
        exception instanceof Error
          ? exception.message
          : "Order could not be saved. Check your connection.",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">Order Collection</h1>
          <p className="text-sm text-muted-foreground">
            Collect customer orders, save drafts and confirm them as invoices.
          </p>
        </div>
        {writable && !current && (
          <Action
            onClick={() => {
              setError("");
              setNotice("");
              setCurrent({
                id: crypto.randomUUID(),
                number: "Assigned when saved",
                source: "Order Collection",
                customerId: "",
                customerType: "Retail",
                warehouse:
                  catalog.items.find((item) => item.status === "Active")?.warehouse ??
                  catalog.references.warehouses[0] ??
                  "Main Warehouse",
                date: todayDate(),
                dueDate: todayDate(),
                status: "Draft",
                lines: [],
                tax: readCompany().defaultTax,
                paid: 0,
                paymentMethod: "Credit",
                notes: "",
              });
            }}
          >
            New order
          </Action>
        )}
      </div>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-lg bg-muted p-3 text-sm">
          {notice}
        </p>
      )}
      {current && (
        <Panel title={`Order ${current.number}`}>
          <fieldset disabled={busy} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <SelectField
                label="Customer"
                required
                value={current.customerId}
                options={customers
                  .filter(
                    (customer) =>
                      customer.status === "Active" || customer.id === current.customerId,
                  )
                  .map((customer) => ({ value: customer.id, label: customer.name }))}
                onChange={(id) =>
                  setCurrent({
                    ...current,
                    customerId: id,
                    dueDate: addDays(
                      current.date,
                      customers.find((customer) => customer.id === id)?.creditDays ?? 0,
                    ),
                  })
                }
              />
              <SelectField
                label="Pricing"
                value={current.customerType ?? "Retail"}
                options={["Retail", "Wholesale"]}
                onChange={(value) =>
                  run(() =>
                    setCurrent(
                      changeInvoiceCustomerType(
                        current,
                        value as "Retail" | "Wholesale",
                        catalog.items,
                      ),
                    ),
                  )
                }
              />
              <SelectField
                label="Warehouse (changing clears items)"
                value={current.warehouse ?? "Main Warehouse"}
                options={catalog.references.warehouses.map((warehouse) => ({
                  value: warehouse,
                  label: `${warehouse} (${catalog.items.filter((item) => item.status === "Active" && item.warehouse === warehouse).length} items)`,
                }))}
                onChange={(warehouse) => setCurrent({ ...current, warehouse, lines: [] })}
              />
              <TextField
                label="Order date"
                type="date"
                value={current.date}
                onChange={(event) =>
                  setCurrent({
                    ...current,
                    date: event.target.value,
                    dueDate: event.target.value
                      ? addDays(
                          event.target.value,
                          customers.find((customer) => customer.id === current.customerId)
                            ?.creditDays ?? 0,
                        )
                      : "",
                  })
                }
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Changing pricing updates all item prices. Orders start on credit; payment can be
              entered on the invoice.
            </p>
            <ItemPicker
              key={`${current.id}:${current.warehouse}`}
              items={catalog.items}
              warehouse={current.warehouse ?? "Main Warehouse"}
              customerType={current.customerType ?? "Retail"}
              onAdd={(item, quantity) =>
                setCurrent(addInvoiceItem(current, item, quantity, records, catalog.items))
              }
            />
            <div className="space-y-3">
              {current.lines.map((line, index) => (
                <div key={line.id} className="rounded-lg border p-3">
                  <strong>
                    {index + 1}. {catalog.items.find((item) => item.id === line.productId)?.name}
                  </strong>
                  <div className="mt-2 flex flex-wrap items-end gap-3">
                    <div className="w-28">
                      <TextField
                        label="Quantity"
                        type="number"
                        min={1}
                        step={1}
                        value={line.quantity}
                        onChange={(event) =>
                          setCurrent({
                            ...current,
                            lines: current.lines.map((entry) =>
                              entry.id === line.id
                                ? { ...entry, quantity: Number(event.target.value) }
                                : entry,
                            ),
                          })
                        }
                      />
                    </div>
                    <p className="py-2 text-sm">{money(line.price)} each</p>
                    <Action
                      secondary
                      onClick={() =>
                        setCurrent({
                          ...current,
                          lines: current.lines.filter((entry) => entry.id !== line.id),
                        })
                      }
                    >
                      Remove
                    </Action>
                  </div>
                </div>
              ))}
            </div>
            <label className="block space-y-2 text-sm font-bold">
              Order / delivery notes
              <textarea
                className={`${control} h-24 py-2`}
                maxLength={2000}
                value={current.notes}
                onChange={(event) => setCurrent({ ...current, notes: event.target.value })}
              />
            </label>
            <p className="text-lg font-extrabold">Order total: {money(totals(current).total)}</p>
            <div className="flex flex-wrap gap-2">
              <Action disabled={!current.lines.length} onClick={() => void save(false)}>
                {busy ? "Saving..." : "Save order"}
              </Action>
              <Action secondary disabled={!current.lines.length} onClick={() => void save(true)}>
                Confirm as invoice
              </Action>
              <Action
                secondary
                onClick={() => {
                  setCurrent(null);
                  setError("");
                }}
              >
                Close without saving
              </Action>
            </div>
          </fieldset>
        </Panel>
      )}
      <label className="block space-y-2 text-sm font-bold">
        Search saved orders
        <input
          className={control}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Order number or customer"
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        {orders.map((order) => (
          <Panel key={order.id} title={order.number}>
            <p className="font-bold">
              {order.customerSnapshot?.name ??
                customers.find((customer) => customer.id === order.customerId)?.name}
            </p>
            <p className="text-sm">
              {order.date} / {order.customerType ?? "Retail"} /{" "}
              {order.status === "Draft" ? "Awaiting confirmation" : order.status}
            </p>
            <p className="font-bold">{money(totals(order).total)}</p>
            {writable && order.status === "Draft" && !current && (
              <Action
                secondary
                onClick={() => {
                  setCurrent(order);
                  setError("");
                  setNotice("");
                }}
              >
                Open order
              </Action>
            )}
          </Panel>
        ))}
      </div>
      {!orders.length && (
        <p className="text-sm text-muted-foreground">No collected orders match this search.</p>
      )}
    </div>
  );
}
