import { useState } from "react";
import { readInvoices, netInvoiceLines, totals, money } from "@/lib/invoices";
import { recordSalesReturn } from "@/lib/database-client";
import { todayDate } from "@/lib/company";
import { useAuth } from "@/hooks/use-auth";
import { Action, Feedback, Panel, SelectField, TextField } from "./CatalogUi";
import { DocumentActions } from "./DocumentActions";
import { salesReturnDocument } from "@/lib/documents";

export function SalesReturns() {
  const user = useAuth();
  const [invoices, setInvoices] = useState(readInvoices);
  const [invoiceId, setInvoiceId] = useState("");
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [restock, setRestock] = useState<Record<string, boolean>>({});
  const [date, setDate] = useState(todayDate());
  const [reason, setReason] = useState("");
  const [method, setMethod] = useState<"Cash" | "Card" | "Bank Transfer" | "Other">("Cash");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const invoice = invoices.find((i) => i.id === invoiceId);
  const validQuantities = Object.entries(quantities).every(
    ([id, quantity]) =>
      Number.isInteger(quantity) &&
      quantity >= 0 &&
      quantity <=
        (invoice ? (netInvoiceLines(invoice).find((l) => l.id === id)?.quantity ?? 0) : 0),
  );
  const lines = Object.entries(quantities)
    .filter(([, quantity]) => quantity > 0)
    .map(([lineId, quantity]) => ({ lineId, quantity, restock: restock[lineId] !== false }));
  const preview =
    invoice && validQuantities
      ? totals({
          ...invoice,
          returns: [
            ...(invoice.returns ?? []),
            { id: "preview", date, reason, lines, refundMethod: method, credit: 0, refund: 0 },
          ],
        })
      : null;
  const credit = invoice && preview ? totals(invoice).total - preview.total : 0;
  const refund = invoice && preview ? Math.max(0, invoice.paid - preview.total) : 0;
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-extrabold">Sales returns</h1>
      <p className="text-sm text-muted-foreground">
        Record sellable or damaged returns. Select restock only for goods ready to sell again. The
        value reduces the invoice balance; any excess is recorded as a refund. This does not send
        money to the customer.
      </p>
      <Feedback error={error} notice={notice} />
      <SelectField
        label="Original invoice"
        disabled={busy}
        value={invoiceId}
        onChange={(id) => {
          setInvoiceId(id);
          setQuantities({});
          setRestock({});
          setReason("");
          setError("");
          setNotice("");
        }}
        options={invoices
          .filter((i) => i.status === "Confirmed")
          .map((i) => ({
            value: i.id,
            label: `${i.number} · ${i.customerSnapshot?.name ?? i.customerId}`,
          }))}
      />
      {invoice && (
        <>
          <Panel title="Return items">
            <fieldset disabled={busy || user.role === "viewer"} className="space-y-4">
              <TextField
                label="Return date"
                type="date"
                value={date}
                min={invoice.date}
                onChange={(e) => setDate(e.target.value)}
              />
              {netInvoiceLines(invoice).map((line) => (
                <div key={line.id} className="rounded-lg border p-3">
                  <strong>{line.productName || line.productId}</strong>
                  <p className="text-sm">Available to return: {line.quantity}</p>
                  <TextField
                    label="Quantity to return"
                    type="number"
                    min={0}
                    max={line.quantity}
                    step={1}
                    value={quantities[line.id] || 0}
                    onChange={(e) =>
                      setQuantities({ ...quantities, [line.id]: Number(e.target.value) })
                    }
                  />
                  <label className="mt-2 flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={restock[line.id] !== false}
                      onChange={(e) => setRestock({ ...restock, [line.id]: e.target.checked })}
                    />
                    Restock in original warehouse (uncheck if damaged)
                  </label>
                </div>
              ))}
              <TextField
                label="Reason"
                value={reason}
                maxLength={500}
                onChange={(e) => setReason(e.target.value)}
                required
              />
              {refund > 0 && (
                <SelectField
                  label="Refund method (record only)"
                  value={method}
                  onChange={(v) => setMethod(v as typeof method)}
                  options={["Cash", "Card", "Bank Transfer", "Other"]}
                />
              )}
              <p>
                Return credit: <strong>{money(credit)}</strong> · Refund to record:{" "}
                <strong>{money(refund)}</strong>
              </p>
              <Action
                disabled={!lines.length || !reason.trim() || !validQuantities}
                onClick={async () => {
                  if (busy) return;
                  setBusy(true);
                  setError("");
                  setNotice("");
                  try {
                    const result = await recordSalesReturn(invoice.id, {
                      id: crypto.randomUUID(),
                      date,
                      reason,
                      lines,
                      refundMethod: method,
                    });
                    setInvoices(readInvoices());
                    setQuantities({});
                    setReason("");
                    setNotice(
                      `Return saved. Credit ${money(result.credit)}; refund recorded ${money(result.refund)}. Selected sellable quantities restocked.`,
                    );
                  } catch (e) {
                    setError(e instanceof Error ? e.message : "Return failed.");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {busy ? "Recording return…" : "Confirm return and record refund"}
              </Action>
            </fieldset>
          </Panel>
          <Panel title="Return history">
            {(invoice.returns ?? []).map((r) => (
              <article key={r.id} className="border-b py-3 text-sm">
                <strong>
                  {r.date} · {money(r.credit)}
                </strong>
                <p>{r.reason}</p>
                <p>
                  {r.lines.filter((l) => l.restock === false).reduce((n, l) => n + l.quantity, 0)}{" "}
                  damaged / not restocked
                </p>
                <p>
                  {r.lines.reduce((n, l) => n + l.quantity, 0)} items · Refund {money(r.refund)} (
                  {r.refundMethod})
                </p>
                <DocumentActions data={salesReturnDocument(invoice, r)} />
              </article>
            ))}
            {!invoice.returns?.length && <p>No returns recorded.</p>}
          </Panel>
        </>
      )}
    </div>
  );
}
