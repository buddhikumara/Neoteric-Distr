import { CustomerSelect } from "./CustomerSelect";
import { InvoiceCheckout } from "./InvoiceCheckout";
import { useFeedback } from "@/hooks/use-feedback";
import { ReceiptText } from "lucide-react";
import { saveInvoice, updateFinalized, reviseInvoice, cancelOrder } from "@/lib/database-client";
import { activeCompanyId } from "@/lib/company";
import { useAuth } from "@/hooks/use-auth";
import { ItemPicker } from "./ItemPicker";
import { QuickCustomerDialog } from "./QuickCustomerDialog";
import { InvoiceItemGrid } from "./DocumentItemGrids";
import { addInvoiceItem, changeInvoiceCustomerType } from "@/lib/item-picker";
import { useEffect, useState, type ReactNode } from "react";
import {
  paymentMethods,
  type PaymentMethod,
  available,
  money,
  readInvoices,
  lineTotal,
  totals,
  validateInvoice,
  netInvoiceLines,
  type Invoice,
} from "@/lib/invoices";
import { readCatalog, seedItems, type Item } from "@/lib/catalog";
import { readCustomers, type Customer } from "@/lib/customers";
import { addDays, readCompany, defaultCompany, type Company } from "@/lib/company";
import { InvoiceShippingFields } from "./InvoiceShippingFields";
import { InvoicePrintOptions } from "./InvoicePrintOptions";

const inputClass = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";
function Button({
  children,
  onClick,
  disabled = false,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      disabled={disabled}
      onClick={onClick}
      className="rounded-md border border-border bg-primary px-4 py-2 text-sm font-bold text-primary-foreground disabled:opacity-40"
    >
      {children}
    </button>
  );
}
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1 text-xs font-bold">
      <span>{label}</span>
      {children}
    </label>
  );
}
function fresh(): Invoice {
  const today = new Date();
  const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  return {
    id: crypto.randomUUID(),
    number: "Assigned when saved",
    date,
    dueDate: date,
    customerId: "",
    customerType: "Retail",
    warehouse: "Main Warehouse",
    status: "Draft",
    lines: [],
    tax: readCompany().defaultTax,
    paid: 0,
    paymentMethod: "Credit",
    billDiscountType: "Amount",
    billDiscount: 0,
    notes: "",
  };
}
function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function Invoices({
  create,
  go,
}: {
  create: boolean;
  go: (page: "invoices" | "new-invoice") => void;
}) {
  const [records, setRecords] = useState<Invoice[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [company, setCompany] = useState<Company>(defaultCompany);
  const [products, setProducts] = useState<Item[]>(seedItems);
  const [warehouses, setWarehouses] = useState<string[]>([]);
  const [current, setCurrent] = useState<Invoice | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useFeedback(error, notice);
  const [loaded, setLoaded] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const [receiptMethod, setReceiptMethod] = useState<PaymentMethod>("Cash");
  const [payment, setPayment] = useState("");
  const [voidPending, setVoidPending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saveKind, setSaveKind] = useState<"draft" | "confirm">("confirm");
  const actor = useAuth();
  const [emailNotice, setEmailNotice] = useState("");
  useEffect(() => {
    const listener = (event: Event) => setEmailNotice((event as CustomEvent<string>).detail);
    window.addEventListener("invoice-email-notice", listener);
    return () => window.removeEventListener("invoice-email-notice", listener);
  }, []);
  useEffect(() => {
    try {
      setRecords(readInvoices());
      setCustomers(readCustomers());
      setCompany(readCompany());
      const catalog = readCatalog();
      setProducts(catalog.items);
      setWarehouses(catalog.references.warehouses);
      setLoaded(true);
      setCurrent(create ? fresh() : null);
    } catch {
      setError(
        "Saved invoices could not be loaded. The database may be unavailable. Existing data has not been overwritten.",
      );
    }
    setNotice("");
    setPayment("");
    setVoidPending(false);
  }, [create]);
  const run = async (action: () => void | Promise<void>) => {
    setError("");
    setNotice("");
    try {
      await action();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Unable to save invoice. Check the database connection.",
      );
    }
  };
  const applyDraft = (next: Invoice) => {
    const original = records.find(
      (record) => record.id === next.id && record.status === "Confirmed",
    );
    if (original) {
      setCurrent({
        ...next,
        paid: original.paid,
        paymentMethod: original.paymentMethod,
        paymentReference: original.paymentReference,
      });
      return;
    }
    if (
      current?.paymentMethod &&
      current.paymentMethod !== "Credit" &&
      next.paymentMethod === current.paymentMethod &&
      current.paid === totals(current).total &&
      next.paid === current.paid
    ) {
      next = { ...next, paid: Math.max(0, totals(next).total) };
    }
    setCurrent(next);
  };
  const change = (patch: Partial<Invoice>) => {
    if (current) applyDraft({ ...current, ...patch });
  };
  const save = async (confirm: boolean, cashRefund = 0) => {
    if (!current || busy) return;
    setSaveKind(confirm ? "confirm" : "draft");
    setBusy(true);
    try {
      await run(async () => {
        const revising = records.some(
          (record) => record.id === current.id && record.status === "Confirmed",
        );
        if (revising && !confirm)
          throw new Error("Use Confirm invoice to save revisions to a confirmed invoice.");
        if (!current.customerId)
          throw new Error("Select a customer before saving the invoice draft.");
        if (!current.lines.length)
          throw new Error("Add at least one item to the grid before saving the invoice draft.");
        validateInvoice(
          revising && cashRefund > 0 ? { ...current, paid: current.paid - cashRefund } : current,
          records,
          confirm,
          revising,
        );
        const saved = revising
          ? await reviseInvoice(current, cashRefund)
          : await saveInvoice(current, confirm);
        setCurrent(saved);
        setRecords(readInvoices());
        setNotice(
          cashRefund > 0
            ? `Invoice revised. Cash refund of ${money(cashRefund)} recorded.`
            : confirm
              ? "Invoice confirmed and saved. Use Print / Save PDF to generate your document."
              : `Draft ${saved.number} saved. You can reopen it from Invoices.`,
        );
      });
    } finally {
      setBusy(false);
    }
  };
  const visible = records
    .filter(
      (i) =>
        (filter === "All" ||
          i.status === filter ||
          (filter === "Unpaid" && i.status === "Confirmed" && totals(i).balance > 0)) &&
        `${i.number} ${customers.find((c) => c.id === i.customerId)?.name}`
          .toLowerCase()
          .includes(query.toLowerCase()),
    )
    .sort((a, b) => b.number.localeCompare(a.number));
  const posted = records.filter((i) => i.status === "Confirmed");
  const exportCsv = () => {
    const rows = [
      ["Invoice", "Date", "Due date", "Customer", "Status", "Total", "Paid", "Balance"],
      ...visible.map((i) => [
        i.number,
        i.date,
        i.dueDate,
        customers.find((c) => c.id === i.customerId)?.name ?? "",
        i.status,
        totals(i).total,
        i.paid,
        totals(i).balance,
      ]),
    ];
    download(
      "invoices.csv",
      rows.map((r) => r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(",")).join("\r\n"),
      "text/csv;charset=utf-8",
    );
  };
  const [addingCustomer, setAddingCustomer] = useState(false);
  const editable = current?.status === "Draft";
  const customer = customers.find((c) => c.id === current?.customerId);
  const calculated = current ? totals(current) : null;
  return (
    <div className="space-y-5">
      {addingCustomer && current && editable && actor.role !== "viewer" && (
        <QuickCustomerDialog
          onClose={() => setAddingCustomer(false)}
          onSaved={(customer) => {
            setCustomers(readCustomers());
            change({
              customerId: customer.id,
              dueDate: addDays(current.date, customer.creditDays),
            });
            setAddingCustomer(false);
            setNotice(`${customer.name} added and selected.`);
          }}
        />
      )}
      <style>{`@media print { body:has(#invoice-document) *:has(#invoice-document) { display: block !important; position: static !important; min-height: 0 !important; height: auto !important; margin: 0 !important; padding: 0 !important; transform: none !important; overflow: visible !important; } body:has(#invoice-document) > :not(:has(#invoice-document)), body *:has(#invoice-document) > :not(:has(#invoice-document)):not(#invoice-document) { display: none !important; } #invoice-document { width: 100%; margin: 0; padding: 0; color: black; background: white; border: 0; box-shadow: none; } #invoice-document * { color: black !important; } #invoice-document table { width: 100%; border-collapse: collapse; } #invoice-document th, #invoice-document td { padding: 8px; border-bottom: 1px solid #ddd; } #invoice-document tr { break-inside: avoid; } @page { size: A4; margin: 10mm; } }`}</style>
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-gradient-to-br from-card to-muted/60 p-6">
        <div>
          <p className="mb-2 flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[.2em] text-muted-foreground">
            <ReceiptText size={14} />
            Sales workspace
          </p>
          <h1 className="text-3xl font-extrabold tracking-tight">
            {current ? (editable ? "Create your invoice" : current.number) : "Invoices"}
          </h1>
          <p className="text-sm text-muted-foreground">
            Add items, choose how to pay, and finish with a branded invoice.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {current && (
            <Button
              onClick={() => {
                if (create) go("invoices");
                else {
                  setCurrent(null);
                  setError("");
                  setNotice("");
                }
              }}
            >
              Back to invoices
            </Button>
          )}
          <Button
            disabled={!loaded}
            onClick={() => {
              setCurrent(fresh());
              setNotice("");
              setError("");
              setVoidPending(false);
              setPayment("");
            }}
          >
            New Invoice
          </Button>
        </div>
      </div>
      {error && (
        <div role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-md bg-success-soft p-3 text-sm text-success">
          {notice}
        </div>
      )}
      {!current ? (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              ["Confirmed sales", money(posted.reduce((s, i) => s + totals(i).total, 0))],
              ["Payments received", money(posted.reduce((s, i) => s + i.paid, 0))],
              ["Outstanding", money(posted.reduce((s, i) => s + totals(i).balance, 0))],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border border-border bg-card p-5">
                <p className="text-sm text-muted-foreground">{label}</p>
                <strong className="text-xl">{value}</strong>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-3">
            <input
              aria-label="Search invoices"
              placeholder="Search invoice or customer"
              className={`${inputClass} max-w-sm`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select
              aria-label="Invoice status"
              className={`${inputClass} max-w-40`}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              {["All", "Draft", "Confirmed", "Unpaid", "Void"].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <Button onClick={exportCsv} disabled={!loaded}>
              Export CSV
            </Button>
          </div>
          <div className="space-y-3 md:hidden">
            {visible.map((invoice) => (
              <article key={invoice.id} className="space-y-3 rounded-xl border bg-card p-4">
                <div className="flex justify-between gap-3">
                  <strong>{invoice.number}</strong>
                  <span className="text-sm">
                    {invoice.status === "Void" ? "Cancelled" : invoice.status}
                  </span>
                </div>
                <p>{customers.find((customer) => customer.id === invoice.customerId)?.name}</p>
                <p className="text-sm text-muted-foreground">
                  {invoice.date} · Due {invoice.dueDate}
                </p>
                <div className="flex justify-between">
                  <span>Total {money(totals(invoice).total)}</span>
                  <strong>
                    {invoice.status === "Confirmed" ? `Due ${money(totals(invoice).balance)}` : ""}
                  </strong>
                </div>
                <Button
                  onClick={() => {
                    setCurrent(invoice);
                    setPayment("");
                    setVoidPending(false);
                    setNotice("");
                  }}
                >
                  {invoice.status === "Draft" ? "Open order" : "View invoice / collect payment"}
                </Button>
              </article>
            ))}
            {!visible.length && <p>No invoices match your search.</p>}
          </div>
          <div className="hidden overflow-x-auto rounded-lg border border-border bg-card md:block">
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  {[
                    "Invoice",
                    "Date",
                    "Customer",
                    "Total",
                    "Paid",
                    "Balance",
                    "Status",
                    "Action",
                  ].map((h) => (
                    <th className="p-3" key={h}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((i) => (
                  <tr className="border-t border-border" key={i.id}>
                    <td className="p-3">{i.number}</td>
                    <td className="p-3">{i.date}</td>
                    <td className="p-3">{customers.find((c) => c.id === i.customerId)?.name}</td>
                    <td className="p-3">{money(totals(i).total)}</td>
                    <td className="p-3">{money(i.paid)}</td>
                    <td className="p-3">{i.status === "Void" ? "—" : money(totals(i).balance)}</td>
                    <td className="p-3">
                      {i.status === "Confirmed"
                        ? totals(i).balance === 0
                          ? "Paid"
                          : i.paid > 0
                            ? "Part paid"
                            : "Unpaid"
                        : i.status}
                    </td>
                    <td className="p-3">
                      <Button
                        onClick={() => {
                          setCurrent(i);
                          setPayment("");
                          setVoidPending(false);
                          setNotice("");
                        }}
                      >
                        {i.status === "Draft" ? "Edit" : "View"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {visible.length === 0 && (
              <p className="p-8 text-center text-muted-foreground">
                {loaded ? "No invoices found. Create a new invoice to begin." : "Loading invoices…"}
              </p>
            )}
          </div>
        </>
      ) : (
        <>
          {emailNotice && (
            <p role="status" className="rounded-xl border p-3 text-sm">
              {emailNotice}
            </p>
          )}
          {current.status === "Confirmed" && actor.role !== "viewer" && (
            <Button
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  setBusy(true);
                  try {
                    const response = await fetch("/api/notifications", {
                      method: "POST",
                      headers: { "Content-Type": "application/json", "X-Neoteric-Request": "1" },
                      body: JSON.stringify({ companyId: activeCompanyId(), invoiceId: current.id }),
                      signal: AbortSignal.timeout(35000),
                    });
                    const data = await response.json();
                    if (!response.ok) throw new Error(data.error);
                    setEmailNotice(data.message);
                  } finally {
                    setBusy(false);
                  }
                })
              }
            >
              Email invoice
            </Button>
          )}
          {current.status === "Draft" &&
            records.some((record) => record.id === current.id) &&
            actor.role !== "viewer" && (
              <Button
                disabled={busy}
                onClick={() => {
                  const reason = window.prompt("Reason for cancelling this saved order:");
                  if (!reason?.trim()) return;
                  void run(async () => {
                    setBusy(true);
                    try {
                      const cancelled = await cancelOrder(current.id, reason);
                      setCurrent(cancelled);
                      setRecords(readInvoices());
                      setNotice("Order cancelled.");
                    } finally {
                      setBusy(false);
                    }
                  });
                }}
              >
                Cancel order
              </Button>
            )}
          {current.cancellation && (
            <p className="rounded-xl border p-3">Cancelled: {current.cancellation.reason}</p>
          )}
          {!!current.revisionRefunds?.length && (
            <div className="rounded-xl border p-3 text-sm">
              <p className="font-bold">Invoice revision cash refunds</p>
              {current.revisionRefunds.map((refund) => (
                <p key={refund.id}>
                  {new Date(refund.at).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })}
                  {" — "}
                  {money(refund.amount)} cash refunded
                </p>
              ))}
            </div>
          )}
          {!!current.returns?.length && (
            <p className="rounded-xl border p-3 text-sm">
              This invoice has {current.returns.length} return(s). Displayed quantities and totals
              are adjusted for returns. View Sales returns for reasons, refunds and damaged
              quantities.
            </p>
          )}
          {editable && (
            <div className="space-y-6">
              <div className="grid gap-4 rounded-2xl border border-border bg-card p-5 md:grid-cols-3 sm:p-6">
                <div className="md:col-span-3">
                  <p className="text-[10px] font-extrabold uppercase tracking-[.2em] text-muted-foreground">
                    01 / Invoice details
                  </p>
                  <h2 className="mt-2 text-xl font-extrabold">Who are you billing?</h2>
                </div>
                <Field label="Invoice number">
                  <input className={inputClass} value={current.number} readOnly />
                </Field>
                <Field label="Invoice date">
                  <input
                    className={inputClass}
                    type="date"
                    value={current.date}
                    onChange={(e) =>
                      change({
                        date: e.target.value,
                        ...(e.target.value
                          ? { dueDate: addDays(e.target.value, customer?.creditDays ?? 0) }
                          : {}),
                      })
                    }
                  />
                </Field>
                <Field label="Due date">
                  <input
                    className={inputClass}
                    type="date"
                    value={current.dueDate}
                    onChange={(e) => change({ dueDate: e.target.value })}
                  />
                </Field>
                <Field label="Customer">
                  <CustomerSelect
                    customers={customers}
                    value={current.customerId}
                    onChange={(id) => change({
                      customerId: id,
                      ...(current.date ? { dueDate: addDays(current.date, customers.find((c) => c.id === id)?.creditDays ?? 0) } : {}),
                    })}
                  />
                  <Button
                    disabled={
                      busy ||
                      records.some(
                        (record) => record.id === current.id && record.status === "Confirmed",
                      )
                    }
                    onClick={() => setAddingCustomer(true)}
                  >
                    Add customer
                  </Button>
                </Field>
                <Field label="Customer type">
                  <select
                    className={inputClass}
                    value={current.customerType ?? "Retail"}
                    onChange={(e) => {
                      void run(() =>
                        applyDraft(
                          changeInvoiceCustomerType(
                            current,
                            e.target.value as "Retail" | "Wholesale" | "Reseller",
                            products,
                          ),
                        ),
                      );
                    }}
                  >
                    <option value="Retail">Retail</option>
                    <option value="Wholesale">Wholesale</option>
                    <option value="Reseller">Reseller</option>
                  </select>
                  <span className="block font-normal text-muted-foreground">
                    Changing type updates all item prices to the selected rate.
                  </span>
                </Field>
                <Field label="Warehouse (changing clears items)">
                  <select
                    className={inputClass}
                    value={current.warehouse ?? "Main Warehouse"}
                    onChange={(e) => change({ warehouse: e.target.value, lines: [] })}
                  >
                    {warehouses.map((warehouse) => (
                      <option key={warehouse}>{warehouse}</option>
                    ))}
                  </select>
                </Field>
              </div>

              <InvoiceShippingFields invoice={current} customer={customer} onChange={change} />
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-[.2em] text-muted-foreground">
                  02 / Items
                </p>
                <h2 className="mt-2 text-xl font-extrabold">Build the order</h2>
              </div>
              <ItemPicker
                key={`${current.id}:${current.warehouse}`}
                items={products}
                customerType={current.customerType ?? "Retail"}
                warehouse={current.warehouse ?? "Main Warehouse"}
                availableQuantity={(p) =>
                  available(
                    p.id,
                    records.filter((record) => record.id !== current.id),
                    products,
                  ) -
                  current.lines
                    .filter((l) => l.productId === p.id)
                    .reduce((n, l) => n + l.quantity, 0)
                }
                onAdd={(item, quantity) =>
                  applyDraft(
                    addInvoiceItem(
                      current,
                      item,
                      quantity,
                      records.filter((record) => record.id !== current.id),
                      products,
                    ),
                  )
                }
              />
              <label className="flex items-start gap-2 rounded-xl border p-3 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={current.allowNegativeStock ?? false}
                  disabled={busy}
                  onChange={(event) => change({ allowNegativeStock: event.target.checked })}
                />
                <span>
                  <strong>Proceed anyway with insufficient stock</strong>
                  <br />
                  Allows adding zero-stock items and confirming this invoice with a negative stock
                  balance.
                </span>
              </label>
              {products
                .filter((product) => current.lines.some((line) => line.productId === product.id))
                .map((product) => {
                  const stock = available(
                    product.id,
                    records.filter((record) => record.id !== current.id),
                    products,
                  );
                  const required = current.lines
                    .filter((line) => line.productId === product.id)
                    .reduce((sum, line) => sum + line.quantity, 0);
                  return required > stock ? (
                    <p key={product.id} role="status" className="text-sm text-destructive">
                      {product.code} — {product.name}: available {stock}, required {required}. Stock
                      after confirmation: {stock - required}.
                    </p>
                  ) : null;
                })}
              <InvoiceItemGrid invoice={current} items={products} onChange={applyDraft} />
              <InvoiceCheckout
                invoice={current}
                revision={records.some(
                  (record) => record.id === current.id && record.status === "Confirmed",
                )}
                onChange={change}
                onSave={save}
                busy={busy || !loaded}
                saveKind={saveKind}
              />
              {error && (
                <p
                  role="alert"
                  className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive"
                >
                  {error}
                </p>
              )}
              {notice && (
                <p role="status" className="rounded-lg bg-primary/10 p-3 text-sm">
                  {notice}
                </p>
              )}
            </div>
          )}
          {!editable && (
            <div className="flex flex-wrap items-end gap-3">
              <InvoicePrintOptions
                key={`${current.id}:${current.status}`}
                invoice={current}
                customer={customer}
              />
              {current.status === "Confirmed" && (
                <Button
                  onClick={() => {
                    setCurrent({ ...current, status: "Draft" });
                    setNotice(
                      "Editing confirmed invoice items. Recorded payments are preserved. Use Confirm invoice to save changes.",
                    );
                  }}
                >
                  Edit invoice items
                </Button>
              )}
              {current.status === "Confirmed" && (
                <>
                  {calculated && calculated.balance > 0 && (
                    <>
                      <Field label="Payment method">
                        <select
                          className={inputClass}
                          value={receiptMethod}
                          onChange={(e) => setReceiptMethod(e.target.value as PaymentMethod)}
                        >
                          {paymentMethods
                            .filter((m) => m !== "Credit" && m !== "Cheque")
                            .map((m) => (
                              <option key={m}>{m}</option>
                            ))}
                        </select>
                      </Field>
                      <Field label="New payment (LKR)">
                        <input
                          className={inputClass}
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={payment}
                          onChange={(e) => setPayment(e.target.value)}
                        />
                      </Field>
                      <Button
                        onClick={() =>
                          run(async () => {
                            const updated = await updateFinalized(
                              current.id,
                              "payment",
                              Number(payment),
                              receiptMethod,
                            );
                            setCurrent(updated);
                            setRecords(readInvoices());
                            setPayment("");
                            setNotice("Payment recorded.");
                          })
                        }
                      >
                        Record Payment
                      </Button>
                    </>
                  )}
                  {current.paid === 0 && (
                    <Button onClick={() => setVoidPending(true)}>Void Invoice</Button>
                  )}
                </>
              )}
              {voidPending && current.status === "Confirmed" && (
                <div className="flex flex-wrap items-center gap-3 rounded-md border border-border p-3">
                  <span>Void this invoice and restore its stock?</span>
                  <Button
                    onClick={() =>
                      run(async () => {
                        setCurrent(await updateFinalized(current.id, "void"));
                        setRecords(readInvoices());
                        setVoidPending(false);
                        setNotice("Invoice voided. Stock restored.");
                      })
                    }
                  >
                    Confirm void
                  </Button>
                  <Button onClick={() => setVoidPending(false)}>Keep invoice</Button>
                </div>
              )}
            </div>
          )}
          {!editable && (
            <article
              id="invoice-document"
              className="space-y-6 rounded-lg border border-border bg-card p-6"
            >
              <div className="flex justify-between gap-4">
                <div>
                  {company.logo && (
                    <img
                      src={company.logo}
                      alt="Company logo"
                      className="mb-3 h-16 max-w-48 object-contain"
                    />
                  )}
                  <h2 className="text-2xl font-extrabold" style={{ color: company.color }}>
                    {company.name}
                  </h2>
                  <p>{company.address}</p>
                  <p>
                    {company.phone} {company.email}
                  </p>
                  <p>Warehouse: · {current.warehouse ?? "Main Warehouse"}</p>
                </div>
                <div className="text-right">
                  <h2 className="text-xl font-bold">
                    INVOICE{" "}
                    {current.status === "Draft"
                      ? "— DRAFT"
                      : current.status === "Void"
                        ? "— VOID"
                        : ""}
                  </h2>
                  <p>{current.number}</p>
                  <p>Date: {current.date}</p>
                  <p>Due: {current.dueDate}</p>
                  <p>Payment: {current.paymentMethod ?? "Not recorded"}</p>
                  {current.paymentReference && <p>Reference: {current.paymentReference}</p>}
                </div>
              </div>
              <div>
                <p className="text-xs font-bold uppercase text-muted-foreground">Bill to</p>
                <h3 className="font-bold">{customer?.name ?? "Select a customer"}</h3>
                <p>{customer?.address}</p>
                <p>{customer?.phone}</p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr>
                      {["Item", "Qty", "Unit price", "Discount", "Amount"].map((h) => (
                        <th className="border-b border-border p-2" key={h}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {netInvoiceLines(current).map((l) => (
                      <tr key={l.id}>
                        <td className="border-b border-border p-2">
                          {current.status !== "Draft" && l.productName
                            ? l.productName
                            : (products.find((p) => p.id === l.productId)?.name ??
                              "Select product")}
                        </td>
                        <td className="p-2">{l.quantity}</td>
                        <td className="p-2">{money(l.price)}</td>
                        <td className="p-2">{l.discount}%</td>
                        <td className="p-2">{money(lineTotal(l))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {calculated && (
                <dl className="ml-auto max-w-sm space-y-2">
                  {[
                    ["Subtotal", calculated.subtotal],
                    ["Item discounts", calculated.lineDiscount],
                    ["Bill discount", calculated.billDiscount],
                    [`Tax (${current.tax}%)`, calculated.tax],
                    ["Total", calculated.total],
                    ["Paid", current.paid],
                    [
                      current.status === "Void" ? "Voided amount" : "Balance due",
                      calculated.balance,
                    ],
                  ].map(([label, value]) => (
                    <div className="flex justify-between gap-8" key={label}>
                      <dt>{label}</dt>
                      <dd className="font-bold">{money(Number(value))}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {current.notes && (
                <p className="whitespace-pre-wrap break-words text-sm">{current.notes}</p>
              )}
              <p className="border-t border-border pt-4 text-xs text-muted-foreground">
                {current.status === "Draft"
                  ? "Draft preview — not a confirmed sale."
                  : current.status === "Void"
                    ? "This invoice has been voided."
                    : "Thank you for your business."}
              </p>
            </article>
          )}
        </>
      )}
    </div>
  );
}
