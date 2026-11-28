import { useFeedback } from "@/hooks/use-feedback";
import { useState } from "react";
import { readInvoices, totals, money, paymentMethods, type ReceiptEntry } from "@/lib/invoices";
import { readCustomers } from "@/lib/customers";
import { todayDate } from "@/lib/company";
import { recordReceipt, changeCheque } from "@/lib/database-client";
import { useAuth } from "@/hooks/use-auth";
import { Action, Panel, SelectField, TextField } from "./CatalogUi";
import { DocumentActions } from "./DocumentActions";

export function Receipts({ chequesOnly = false }: { chequesOnly?: boolean }) {
  const user = useAuth();
  const [invoiceId, setInvoiceId] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useFeedback(error, notice);
  const [busy, setBusy] = useState(false);
  const fresh = (): ReceiptEntry => ({
    id: crypto.randomUUID(),
    date: todayDate(),
    amount: 0,
    method: chequesOnly ? "Cheque" : "Cash",
    reference: "",
    bank: "",
    chequeDate: todayDate(),
    status: "Pending",
  });
  const [entry, setEntry] = useState<ReceiptEntry>(fresh);
  const invoices = readInvoices();
  const customers = readCustomers();
  const customerName = (id: string) => customers.find((customer) => customer.id === id)?.name ?? id;
  const rows = invoices
    .flatMap((invoice) => (invoice.receipts ?? []).map((receipt) => ({ invoice, receipt })))
    .filter(
      ({ invoice, receipt }) =>
        (!chequesOnly || receipt.method === "Cheque") &&
        (!status || receipt.status === status) &&
        `${invoice.number} ${customerName(invoice.customerId)} ${receipt.reference} ${receipt.bank}`
          .toLowerCase()
          .includes(query.toLowerCase()),
    );
  const run = async (action: () => Promise<unknown>, message: string) => {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      setNotice(message);
    } catch (exception) {
      setError(exception instanceof Error ? exception.message : "Unable to save.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">
        {chequesOnly ? "Cheque Management" : "Customer Receipts"}
      </h1>
      <p className="text-sm text-muted-foreground">
        Record receipts against confirmed invoices. Pending cheques reduce the balance only when
        cleared. Returning a cleared cheque restores the outstanding amount.
      </p>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {user.role !== "viewer" && (
        <Panel title={chequesOnly ? "Add cheque" : "New receipt"}>
          <fieldset disabled={busy} className="space-y-3">
            <SelectField
              label="Invoice"
              value={invoiceId}
              onChange={setInvoiceId}
              options={invoices
                .filter((invoice) => invoice.status === "Confirmed" && totals(invoice).balance > 0)
                .map((invoice) => ({
                  value: invoice.id,
                  label: `${invoice.number} / ${customerName(invoice.customerId)} / ${money(totals(invoice).balance)} outstanding`,
                }))}
            />
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <TextField
                label="Amount (LKR)"
                type="number"
                min="0.01"
                step="0.01"
                value={entry.amount || ""}
                onChange={(event) => setEntry({ ...entry, amount: Number(event.target.value) })}
              />
              <TextField
                label="Received date"
                type="date"
                value={entry.date}
                onChange={(event) => setEntry({ ...entry, date: event.target.value })}
              />
              {!chequesOnly && (
                <SelectField
                  label="Method"
                  value={entry.method}
                  onChange={(method) =>
                    setEntry({ ...entry, method: method as ReceiptEntry["method"] })
                  }
                  options={paymentMethods.filter((method) => method !== "Credit")}
                />
              )}
              <TextField
                label={entry.method === "Cheque" ? "Cheque number" : "Payment reference"}
                maxLength={100}
                value={entry.reference}
                onChange={(event) => setEntry({ ...entry, reference: event.target.value })}
              />
              {entry.method === "Cheque" && (
                <>
                  <TextField
                    label="Bank"
                    maxLength={100}
                    value={entry.bank}
                    onChange={(event) => setEntry({ ...entry, bank: event.target.value })}
                  />
                  <TextField
                    label="Cheque date"
                    type="date"
                    value={entry.chequeDate}
                    onChange={(event) => setEntry({ ...entry, chequeDate: event.target.value })}
                  />
                </>
              )}
            </div>
            <Action
              disabled={busy || !invoiceId}
              onClick={() =>
                void run(async () => {
                  await recordReceipt(invoiceId, entry);
                  setEntry(fresh());
                  setInvoiceId("");
                }, "Receipt saved.")
              }
            >
              {busy
                ? "Saving..."
                : entry.method === "Cheque"
                  ? "Save pending cheque"
                  : "Save receipt"}
            </Action>
          </fieldset>
        </Panel>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          label="Search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Invoice, customer, reference or bank"
        />
        <SelectField
          label="Status"
          value={status}
          onChange={setStatus}
          placeholder="All statuses"
          options={
            chequesOnly
              ? ["Pending", "Cleared", "Returned"]
              : ["Posted", "Pending", "Cleared", "Returned"]
          }
        />
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        {rows.map(({ invoice, receipt }) => (
          <Panel
            key={receipt.id}
            title={`${invoice.number} / ${receipt.reference || receipt.id.slice(0, 8)}`}
          >
            <strong>{invoice.customerSnapshot?.name ?? customerName(invoice.customerId)}</strong>
            <p>
              {money(receipt.amount)} / {receipt.method} / {receipt.status}
            </p>
            <p className="text-sm">
              Received {receipt.date}
              {receipt.method === "Cheque"
                ? ` / ${receipt.bank || "Bank not recorded"} / Cheque date ${receipt.chequeDate || "not recorded"}`
                : ""}
            </p>
            {user.role !== "viewer" &&
              receipt.method === "Cheque" &&
              invoice.status === "Confirmed" && (
                <div className="flex gap-2">
                  {receipt.status === "Pending" && (
                    <Action
                      disabled={busy}
                      onClick={() =>
                        void run(
                          () => changeCheque(invoice.id, receipt.id, "Cleared"),
                          "Cheque cleared and invoice balance updated.",
                        )
                      }
                    >
                      Mark cleared
                    </Action>
                  )}
                  {["Pending", "Cleared"].includes(receipt.status) && (
                    <Action
                      secondary
                      disabled={busy}
                      onClick={() =>
                        void run(
                          () => changeCheque(invoice.id, receipt.id, "Returned"),
                          "Cheque returned. Invoice balance updated.",
                        )
                      }
                    >
                      Mark returned
                    </Action>
                  )}
                </div>
              )}
            <DocumentActions
              data={{
                title: receipt.method === "Cheque" ? "Cheque Acknowledgement" : "Payment Receipt",
                number: `RCP-${receipt.id}`,
                date: receipt.date,
                status: receipt.status,
                partyTitle: "RECEIVED FROM",
                party: [invoice.customerSnapshot?.name ?? customerName(invoice.customerId)],
                columns: ["Invoice", "Method", "Reference", "Amount"],
                rows: [[invoice.number, receipt.method, receipt.reference, money(receipt.amount)]],
                notes:
                  receipt.status === "Pending"
                    ? "Cheque pending clearance. This acknowledgement is not confirmation of cleared payment."
                    : receipt.status === "Returned"
                      ? "Cheque returned; this document does not represent a settled payment."
                      : "Payment recorded against the invoice.",
              }}
            />
          </Panel>
        ))}
      </div>
      {!rows.length && <p>No matching receipt records.</p>}
      <p className="text-xs text-muted-foreground">
        Payments recorded before receipt tracking remain included in invoice balances. Their
        individual receipt details may not be available. Supplier payments are managed separately
        under Supplier Payments.
      </p>
    </div>
  );
}
