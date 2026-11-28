import { CustomerSelect } from "./CustomerSelect";
import { useFeedback } from "@/hooks/use-feedback";
import { useState, useEffect } from "react";
import { readCatalog } from "@/lib/catalog";
import { readCustomers } from "@/lib/customers";
import { readInvoices, totals, money, available, type Invoice } from "@/lib/invoices";
import { addDays, todayDate, readCompany } from "@/lib/company";
import { addInvoiceItem, changeInvoiceCustomerType } from "@/lib/item-picker";
import { saveInvoice, cancelOrder } from "@/lib/database-client";
import { useAuth } from "@/hooks/use-auth";
import { ItemPicker } from "./ItemPicker";
import { QuickCustomerDialog } from "./QuickCustomerDialog";
import { DocumentActions } from "./DocumentActions";
import { invoiceDocument, loadingChecklistDocument } from "@/lib/documents";
import { Action, Panel, SelectField, TextField, control } from "./CatalogUi";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "./ui/alert-dialog";

export function OrderCollection() {
  const user = useAuth();
  const [current, setCurrent] = useState<Invoice | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useFeedback(error, notice);
  const [busy, setBusy] = useState(false);
  const [addingCustomer, setAddingCustomer] = useState(false);
  const [pickerVersion, setPickerVersion] = useState(0);
  const [stockWarning, setStockWarning] = useState<{
    order: Invoice;
    save: boolean;
    message: string;
  } | null>(null);
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [emailNotice, setEmailNotice] = useState("");
  useEffect(() => {
    const listener = (event: Event) => setEmailNotice((event as CustomEvent<string>).detail);
    window.addEventListener("invoice-email-notice", listener);
    return () => window.removeEventListener("invoice-email-notice", listener);
  }, []);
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
  const save = async (confirm: boolean, allowShortage = false) => {
    if (!current || busy) return;
    const orderedItemIds = new Set(current.lines.map((line) => line.productId));
    const shortages = catalog.items.flatMap((item) => {
      if (!orderedItemIds.has(item.id)) return [];
      const required = current.lines
        .filter((line) => line.productId === item.id)
        .reduce((sum, line) => sum + line.quantity, 0);
      const stock = available(item.id, records, catalog.items);
      return required > stock
        ? [`${item.code} — ${item.name}: available ${stock}, required ${required}.`]
        : [];
    });
    if (shortages.length && !allowShortage) {
      setStockWarning({ order: current, save: true, message: shortages.join("\n") });
      return;
    }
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
      {addingCustomer && current && writable && (
        <QuickCustomerDialog
          onClose={() => setAddingCustomer(false)}
          onSaved={(customer) => {
            setCurrent((order) =>
              order
                ? {
                    ...order,
                    customerId: customer.id,
                    dueDate: addDays(order.date, customer.creditDays),
                  }
                : order,
            );
            setAddingCustomer(false);
            setNotice(`${customer.name} added and selected.`);
          }}
        />
      )}
      <AlertDialog
        open={!!stockWarning}
        onOpenChange={(open) => {
          if (!open) setStockWarning(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Insufficient stock</AlertDialogTitle>
            <AlertDialogDescription className="max-h-60 overflow-y-auto whitespace-pre-line">
              {stockWarning?.message}
              {"\n\n"}You can collect this order anyway. It will remain a draft until enough stock
              is available to confirm the invoice.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Go back</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!stockWarning) return;
                if (stockWarning.save) void save(false, true);
                else {
                  setCurrent(stockWarning.order);
                  setPickerVersion((version) => version + 1);
                }
                setStockWarning(null);
              }}
            >
              {stockWarning?.save ? "Save order anyway" : "Add to order anyway"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {emailNotice && (
        <p role="status" className="rounded-xl border p-3 text-sm">
          {emailNotice}
        </p>
      )}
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
            <div className="grid min-w-0 gap-3">
              <div className="space-y-2">
                <div className="space-y-1.5">
                  <span className="text-xs font-bold">Customer *</span>
                  <CustomerSelect
                    customers={customers}
                    value={current.customerId}
                    onChange={(id) => setCurrent({
                      ...current,
                      customerId: id,
                      dueDate: addDays(current.date, customers.find((customer) => customer.id === id)?.creditDays ?? 0),
                    })}
                  />
                </div>
                <Action secondary onClick={() => setAddingCustomer(true)}>
                  Add customer
                </Action>
              </div>
              <SelectField
                label="Pricing"
                value={current.customerType ?? "Retail"}
                options={["Retail", "Wholesale", "Reseller"]}
                onChange={(value) =>
                  run(() =>
                    setCurrent(
                      changeInvoiceCustomerType(
                        current,
                        value as "Retail" | "Wholesale" | "Reseller",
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
              key={`${current.id}:${current.warehouse}:${pickerVersion}`}
              items={catalog.items}
              warehouse={current.warehouse ?? "Main Warehouse"}
              customerType={current.customerType ?? "Retail"}
              availableQuantity={(item) => available(item.id, records, catalog.items)}
              onAdd={(item, quantity) => {
                const next = addInvoiceItem(current, item, quantity, records, catalog.items, true);
                const required = next.lines
                  .filter((line) => line.productId === item.id)
                  .reduce((sum, line) => sum + line.quantity, 0);
                const stock = available(item.id, records, catalog.items);
                if (required > stock) {
                  setStockWarning({
                    order: next,
                    save: false,
                    message: `${item.code} — ${item.name}: available ${stock} ${item.unit}, required ${required}.`,
                  });
                  return false;
                }
                setCurrent(next);
                return true;
              }}
            />
            <div className="space-y-3">
              {current.lines.map((line, index) => (
                <div key={line.id} className="rounded-lg border p-3">
                  <strong>
                    {index + 1}. {catalog.items.find((item) => item.id === line.productId)?.code} —{" "}
                    {catalog.items.find((item) => item.id === line.productId)?.name}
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
                  <label className="mt-3 block space-y-1.5 text-xs font-bold">
                    Item note / design details
                    <textarea
                      className={`${control} min-h-20 py-2`}
                      maxLength={500}
                      value={line.notes ?? ""}
                      placeholder="e.g. Design 1 - 2 pcs; Design 2 - 1 pc"
                      onChange={(event) =>
                        setCurrent({
                          ...current,
                          lines: current.lines.map((entry) =>
                            entry.id === line.id ? { ...entry, notes: event.target.value } : entry,
                          ),
                        })
                      }
                    />
                    <span className="block font-normal text-muted-foreground">
                      Printed on the order and loading checklist. Set the total pieces in Quantity
                      above.
                    </span>
                  </label>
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
      <div className="grid min-w-0 gap-3">
        {orders.map((order) => (
          <Panel key={order.id} title={order.number}>
            <p className="font-bold">
              {order.customerSnapshot?.name ??
                customers.find((customer) => customer.id === order.customerId)?.name}
            </p>
            <p className="text-sm">
              {order.date} / {order.customerType ?? "Retail"} /{" "}
              {order.status === "Draft"
                ? "Awaiting confirmation"
                : order.status === "Void"
                  ? "Cancelled"
                  : order.status}
            </p>
            <p className="font-bold">{money(totals(order).total)}</p>
            <div className="flex min-w-0 flex-nowrap items-center gap-2 overflow-x-auto pb-1 [&>*]:shrink-0 [&_button]:whitespace-nowrap">
            <DocumentActions
              data={{
                ...invoiceDocument(
                  order,
                  catalog,
                  customers.find((customer) => customer.id === order.customerId),
                ),
                title: "Sales Order",
                partyTitle: "CUSTOMER",
                status: order.status === "Void" ? "Cancelled" : order.status,
              }}
            />
            {order.status !== "Void" && (
              <DocumentActions
                data={loadingChecklistDocument(
                  order,
                  catalog,
                  customers.find((customer) => customer.id === order.customerId),
                )}
                printLabel="Print loading checklist"
                downloadLabel="Checklist PDF"
              />
            )}
            {order.cancellation && (
              <p className="text-sm text-muted-foreground">
                Cancelled: {order.cancellation.reason}
              </p>
            )}
            {writable &&
              order.status !== "Void" &&
              (cancelling === order.id ? (
                <div className="space-y-2 py-3">
                  <label className="block text-sm">
                    Cancellation reason
                    <input
                      className={control}
                      value={reason}
                      maxLength={500}
                      onChange={(event) => setReason(event.target.value)}
                    />
                  </label>
                  <p className="text-sm">
                    This keeps the order history and releases any stock committed by an unpaid
                    confirmed order.
                  </p>
                  <Action
                    disabled={busy || !reason.trim()}
                    onClick={async () => {
                      setBusy(true);
                      setError("");
                      try {
                        await cancelOrder(order.id, reason);
                        setCancelling(null);
                        setCurrent(null);
                        setNotice(`${order.number} cancelled.`);
                      } catch (e) {
                        setError(e instanceof Error ? e.message : "Unable to cancel order.");
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    Confirm cancellation
                  </Action>
                  <Action secondary disabled={busy} onClick={() => setCancelling(null)}>
                    Keep order
                  </Action>
                </div>
              ) : (
                <Action
                  secondary
                  disabled={busy}
                  onClick={() => {
                    setCancelling(order.id);
                    setReason("");
                  }}
                >
                  Cancel order
                </Action>
              ))}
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
            </div>
          </Panel>
        ))}
      </div>
      {!orders.length && (
        <p className="text-sm text-muted-foreground">No collected orders match this search.</p>
      )}
    </div>
  );
}
