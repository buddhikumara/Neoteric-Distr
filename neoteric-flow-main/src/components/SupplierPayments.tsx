import { useFeedback } from "@/hooks/use-feedback";
import { useState } from "react";
import { readCatalog, supplierReceiptBalance, supplierPaymentSchema } from "@/lib/catalog";
import { recordSupplierPayment } from "@/lib/database-client";
import { money } from "@/lib/invoices";
import { todayDate } from "@/lib/company";
import { useAuth } from "@/hooks/use-auth";
import { Action, Panel, SelectField, TextField } from "./CatalogUi";

export function SupplierPayments({ outstandingOnly = false }: { outstandingOnly?: boolean }) {
  const user = useAuth();
  const [selected, setSelected] = useState("");
  const [supplier, setSupplier] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayDate());
  const [method, setMethod] = useState("Cash");
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useFeedback(error, notice);
  const catalog = readCatalog();
  const receipts = catalog.receipts.filter(
    (receipt) => receipt.status === "Posted" && (!supplier || receipt.supplierId === supplier),
  );
  const visible = receipts.filter(
    (receipt) => !outstandingOnly || supplierReceiptBalance(receipt).balance > 0,
  );
  const [paymentId, setPaymentId] = useState(() => crypto.randomUUID());
  const save = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await recordSupplierPayment(
        selected,
        supplierPaymentSchema.parse({
          id: paymentId,
          amount: Number(amount),
          date,
          method,
          reference,
        }),
      );
      setNotice("Supplier payment saved.");
      setPaymentId(crypto.randomUUID());
      setSelected("");
      setAmount("");
      setReference("");
    } catch (exception) {
      setError(exception instanceof Error ? exception.message : "Unable to save payment.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">
        {outstandingOnly ? "Supplier Outstanding" : "Supplier Payments"}
      </h1>
      <p className="text-sm text-muted-foreground">
        Posted GRN totals less returns and recorded supplier payments, in LKR. Negative balances are
        supplier credits. Draft GRNs and balances outside this system are excluded.
      </p>
      <SelectField
        label="Supplier"
        value={supplier}
        onChange={setSupplier}
        placeholder="All suppliers"
        options={catalog.suppliers.map((entry) => ({ value: entry.id, label: entry.name }))}
      />
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          [
            "Purchases",
            receipts.reduce((sum, receipt) => sum + supplierReceiptBalance(receipt).total, 0),
          ],
          [
            "Paid",
            receipts.reduce((sum, receipt) => sum + supplierReceiptBalance(receipt).paid, 0),
          ],
          [
            "Returned",
            receipts.reduce((sum, receipt) => sum + supplierReceiptBalance(receipt).returned, 0),
          ],
          [
            "Outstanding",
            receipts.reduce((sum, receipt) => sum + supplierReceiptBalance(receipt).balance, 0),
          ],
        ].map(([label, value]) => (
          <Panel key={String(label)} title={String(label)}>
            <strong>{money(Number(value))}</strong>
          </Panel>
        ))}
      </div>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {selected && (
        <Panel
          title={`Record payment - ${catalog.receipts.find((receipt) => receipt.id === selected)?.number ?? ""}`}
        >
          <fieldset disabled={busy} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField
                label="Amount (LKR)"
                type="number"
                min="0.01"
                step="0.01"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
              />
              <TextField
                label="Payment date"
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
              <SelectField
                label="Method"
                value={method}
                onChange={setMethod}
                options={["Cash", "Card", "Bank Transfer", "Cheque", "Online Payment", "Other"]}
              />
              <TextField
                label="Reference / cheque number"
                maxLength={150}
                value={reference}
                onChange={(event) => setReference(event.target.value)}
              />
            </div>
            <div className="flex gap-2">
              <Action onClick={() => void save()}>{busy ? "Saving..." : "Save payment"}</Action>
              <Action secondary onClick={() => setSelected("")}>
                Cancel
              </Action>
            </div>
          </fieldset>
        </Panel>
      )}
      <div className="grid gap-3 lg:grid-cols-2">
        {visible.map((receipt) => {
          const balance = supplierReceiptBalance(receipt);
          return (
            <Panel key={receipt.id} title={`${receipt.number} / ${receipt.supplierInvoice}`}>
              <p className="font-bold">
                {catalog.suppliers.find((entry) => entry.id === receipt.supplierId)?.name}
              </p>
              <p className="text-sm">
                Total {money(balance.total)} / Paid {money(balance.paid)} / Outstanding{" "}
                {money(balance.balance)}
              </p>
              {balance.balance > 0 && user.role !== "viewer" && (
                <Action
                  secondary
                  disabled={busy}
                  onClick={() => {
                    setSelected(receipt.id);
                    setAmount(String(balance.balance));
                    setError("");
                    setNotice("");
                  }}
                >
                  Record payment
                </Action>
              )}
              {(receipt.payments ?? []).map((payment) => (
                <p key={payment.id} className="border-t pt-2 text-xs">
                  {payment.date} / {payment.method} / {money(payment.amount)}
                  {payment.reference ? ` / ${payment.reference}` : ""}
                </p>
              ))}
            </Panel>
          );
        })}
      </div>
      {!visible.length && (
        <p>No {outstandingOnly ? "outstanding GRNs" : "posted GRNs"} for this supplier.</p>
      )}
    </div>
  );
}
