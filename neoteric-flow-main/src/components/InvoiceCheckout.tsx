import {
  Banknote,
  CreditCard,
  Clock3,
  Landmark,
  ReceiptText,
  Globe,
  Wallet,
  Percent,
  ArrowRight,
  Save,
} from "lucide-react";
import { paymentMethods, totals, money, type Invoice } from "@/lib/invoices";
const icons = {
  Cash: Banknote,
  Card: CreditCard,
  Credit: Clock3,
  "Bank Transfer": Landmark,
  Cheque: ReceiptText,
  "Online Payment": Globe,
  Other: Wallet,
};
export function InvoiceCheckout({
  invoice,
  onChange,
  onSave,
  busy,
  revision = false,
  saveKind = "confirm",
}: {
  invoice: Invoice;
  onChange: (patch: Partial<Invoice>) => void;
  onSave: (confirm: boolean, cashRefund?: number) => void;
  busy: boolean;
  revision?: boolean;
  saveKind?: "draft" | "confirm";
}) {
  const t = totals(invoice);
  const cashRefund = revision ? Math.max(0, Math.round((invoice.paid - t.total) * 100) / 100) : 0;
  const field =
    "mt-2 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm focus:ring-2 focus:ring-primary/20";
  const invalid =
    t.billDiscount > t.subtotal - t.lineDiscount ||
    (invoice.billDiscountType === "Percent" && (invoice.billDiscount ?? 0) > 100) ||
    (!revision && invoice.paid > t.total) ||
    !Number.isFinite(t.total);
  return (
    <section className="grid items-start gap-5 xl:grid-cols-[1.4fr_1fr]">
      <div className="space-y-5 rounded-2xl border border-border bg-card p-5 sm:p-6">
        <div>
          <p className="text-[10px] font-extrabold uppercase tracking-[.2em] text-muted-foreground">
            03 / Checkout
          </p>
          <h2 className="mt-2 text-xl font-extrabold">How is the customer paying?</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Choose a payment method, then review the amount received. Record pending cheques in
            Cheque Management after confirming the invoice.
          </p>
        </div>
        {revision && (
          <p className="text-sm">
            Recorded receipts are preserved. If the revised total is below the amount paid, record
            the difference as a cash refund when saving.
          </p>
        )}
        <fieldset disabled={revision} className="space-y-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {paymentMethods
              .filter((method) => method !== "Cheque")
              .map((method) => {
                const Icon = icons[method];
                const active = invoice.paymentMethod === method;
                return (
                  <button
                    key={method}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      onChange({
                        paymentMethod: method,
                        paid: method === "Credit" ? 0 : Math.max(0, t.total),
                      })
                    }
                    className={`flex min-h-20 flex-col items-start justify-between gap-3 rounded-xl border p-3 text-left text-xs font-bold transition ${active ? "border-primary bg-primary text-primary-foreground shadow-sm" : "border-border bg-background hover:border-primary/50 hover:bg-muted"}`}
                  >
                    <Icon size={20} />
                    {method}
                  </button>
                );
              })}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-xs font-bold">
              Amount received (LKR)
              <input
                type="number"
                min="0"
                step="0.01"
                disabled={invoice.paymentMethod === "Credit"}
                className={field}
                value={Number.isNaN(invoice.paid) ? "" : invoice.paid}
                onChange={(e) =>
                  onChange({ paid: e.target.value === "" ? NaN : Number(e.target.value) })
                }
              />
            </label>
            <label className="text-xs font-bold">
              Payment reference (optional)
              <input
                className={field}
                maxLength={100}
                placeholder="Transaction / cheque reference"
                value={invoice.paymentReference ?? ""}
                onChange={(e) => onChange({ paymentReference: e.target.value })}
              />
            </label>
          </div>
          {invoice.paymentMethod === "Credit" ? (
            <p className="rounded-xl bg-muted p-3 text-xs leading-5 text-muted-foreground">
              The full balance remains on the customer account. Their credit limit and payment term
              will be checked on confirmation.
            </p>
          ) : (
            <button
              type="button"
              className="text-xs font-bold text-primary underline underline-offset-4"
              onClick={() => onChange({ paid: Math.max(0, t.total) })}
            >
              Set amount received to the full total
            </button>
          )}
        </fieldset>
        <label className="block text-xs font-bold">
          Invoice notes
          <textarea
            className={`${field} h-20 py-3`}
            maxLength={2000}
            value={invoice.notes}
            placeholder="Add a note for this invoice…"
            onChange={(e) => onChange({ notes: e.target.value })}
          />
        </label>
      </div>
      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        <div className="border-b border-border bg-muted/50 p-5 sm:p-6">
          <div className="mb-5 flex items-center justify-between">
            <h2 className="text-lg font-extrabold">Bill summary</h2>
            <span className="rounded-full bg-background px-3 py-1 text-xs font-bold">
              {invoice.lines.reduce((sum, l) => sum + l.quantity, 0)} units
            </span>
          </div>
          <div className="grid grid-cols-[1fr_1fr] gap-3">
            <label className="text-xs font-bold">
              <span className="flex items-center gap-1">
                <Percent size={13} />
                Bill discount
              </span>
              <select
                className={field}
                value={invoice.billDiscountType ?? "Amount"}
                onChange={(e) =>
                  onChange({
                    billDiscountType: e.target.value as "Amount" | "Percent",
                    billDiscount: 0,
                  })
                }
              >
                <option value="Amount">Amount (LKR)</option>
                <option value="Percent">Percentage (%)</option>
              </select>
            </label>
            <label className="text-xs font-bold">
              {invoice.billDiscountType === "Percent" ? "Discount %" : "Discount value"}
              <input
                type="number"
                min={0}
                max={
                  invoice.billDiscountType === "Percent"
                    ? 100
                    : Math.max(0, t.subtotal - t.lineDiscount)
                }
                step="0.01"
                className={field}
                value={Number.isNaN(invoice.billDiscount) ? "" : (invoice.billDiscount ?? 0)}
                onChange={(e) =>
                  onChange({ billDiscount: e.target.value === "" ? NaN : Number(e.target.value) })
                }
              />
            </label>
          </div>
          <label className="mt-4 block text-xs font-bold">
            Tax %
            <input
              className={field}
              type="number"
              min="0"
              max="100"
              step="0.01"
              value={Number.isNaN(invoice.tax) ? "" : invoice.tax}
              onChange={(e) =>
                onChange({ tax: e.target.value === "" ? NaN : Number(e.target.value) })
              }
            />
          </label>
          <p className="mt-3 text-[11px] leading-5 text-muted-foreground">
            Bill discount applies after item discounts. Tax is calculated on the discounted amount.
          </p>
        </div>
        <div className="space-y-4 p-5 sm:p-6">
          <dl className="space-y-3 text-sm">
            {[
              ["Subtotal", t.subtotal],
              ["Item discounts", -t.lineDiscount],
              ["Bill discount", -t.billDiscount],
              [`Tax (${invoice.tax}%)`, t.tax],
            ].map(([label, value]) => (
              <div key={label} className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="font-semibold tabular-nums">{money(Number(value))}</dd>
              </div>
            ))}
          </dl>
          <div className="rounded-xl bg-primary p-4 text-primary-foreground">
            <p className="text-xs font-semibold opacity-80">Invoice total</p>
            <p className="mt-1 text-3xl font-extrabold tracking-tight tabular-nums">
              {money(t.total)}
            </p>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Amount received</span>
            <strong>{money(invoice.paid)}</strong>
          </div>
          <div className="flex justify-between border-t border-border pt-3 text-sm">
            <span className="font-bold">Balance due</span>
            <strong className="text-primary">{money(Math.max(0, t.balance))}</strong>
          </div>
          {cashRefund > 0 && (
            <p role="status" className="rounded-xl bg-muted p-3 text-sm">
              Cash refund: <strong>{money(cashRefund)}</strong>. Saving records this cash refund and
              reduces the net amount paid. Hand the cash to the customer separately.
            </p>
          )}
          {invalid && (
            <p role="alert" className="text-xs text-destructive">
              Check the discount and amount received. Neither can exceed the bill amount.
            </p>
          )}
          <button
            type="button"
            disabled={busy || invalid || !invoice.lines.length}
            onClick={() => onSave(true, cashRefund)}
            className="flex w-full items-center justify-between rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-40"
          >
            {busy && saveKind === "confirm"
              ? "Saving…"
              : cashRefund > 0
                ? "Save revisions & record cash refund"
                : revision
                  ? "Save revisions"
                  : "Confirm invoice"}
            <ArrowRight size={17} />
          </button>
          {!revision && (
            <button
              type="button"
              disabled={busy || revision}
              onClick={() => onSave(false)}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-border py-3 text-sm font-bold disabled:opacity-40"
            >
              <Save size={15} />
              {busy && saveKind === "draft" ? "Saving draft…" : "Save draft"}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
