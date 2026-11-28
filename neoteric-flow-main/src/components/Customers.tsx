import { saveCustomer, logReminder } from "@/lib/database-client";
import { useEffect, useState } from "react";
import { readCustomers, type Customer } from "@/lib/customers";
import { readCompany, todayDate } from "@/lib/company";
import { readInvoices, totals, money, type Invoice } from "@/lib/invoices";
import { customerBalance, readReminderLog, reminderDraft } from "@/lib/accounts";
import { nextCode, readCatalog } from "@/lib/catalog";
import { cashText, invoiceDocument, reportDocument } from "@/lib/documents";
import { Action, Feedback, NotesField, Panel, SelectField, Status, TextField } from "./CatalogUi";
import { DocumentActions } from "./DocumentActions";

export function Customers({ overdueOnly = false }: { overdueOnly?: boolean }) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [query, setQuery] = useState("");
  const [onlyOverdue, setOnlyOverdue] = useState(overdueOnly);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState<{ to: string; subject: string; body: string } | null>(null);
  const [logs, setLogs] = useState<ReturnType<typeof readReminderLog>>([]);
  useEffect(() => {
    try {
      setCustomers(readCustomers());
      setInvoices(readInvoices());
      setLogs(readReminderLog());
      setLoaded(true);
    } catch {
      setError("Customer records could not be loaded. Existing data has not been changed.");
    }
  }, []);
  const run = async (fn: () => void | Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      setError("");
      setNotice("");
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to update customer.");
    } finally {
      setBusy(false);
    }
  };
  const customer = customers.find((c) => c.id === selected);
  const balance = customer ? customerBalance(customer, invoices) : null;
  const update = (patch: Partial<Customer>) => {
    if (editing) setEditing({ ...editing, ...patch });
  };
  const visible = customers.filter(
    (c) =>
      `${c.name} ${c.code} ${c.email} ${c.phone}`.toLowerCase().includes(query.toLowerCase()) &&
      (!onlyOverdue || customerBalance(c, invoices).overdue > 0),
  );
  const select = (id: string) => {
    setSelected(id);
    setDraft(null);
    setError("");
    setNotice("");
  };
  const statement =
    customer && balance
      ? reportDocument(
          "Customer Statement",
          ["Reference", "Date", "Due date", "Invoice total", "Paid to date", "Balance"],
          [
            [
              "Opening balance",
              "",
              customer.openingDueDate || "Not specified",
              cashText(customer.opening),
              "",
              cashText(customer.opening),
            ],
            ...balance.sales.map((i) => [
              i.number,
              i.date,
              i.dueDate,
              cashText(totals(i).total),
              cashText(i.paid),
              cashText(totals(i).balance),
            ]),
          ],
          [customer.name, customer.email, `As of ${todayDate()}`],
          [
            ["Credit limit", cashText(customer.limit)],
            ["Overdue", cashText(balance.overdue)],
            ["Outstanding", cashText(balance.outstanding)],
          ],
        )
      : null;
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold">
            {editing
              ? "Customer registration / edit"
              : customer
                ? customer.name
                : overdueOnly
                  ? "Overdue Payments"
                  : "Customers"}
          </h1>
          <p className="text-sm text-muted-foreground">
            Individual customer accounts, credit limits, payment terms and reminders.
          </p>
        </div>
        <div className="flex gap-2">
          {(customer || editing) && (
            <Action
              secondary
              onClick={() => {
                setSelected(null);
                setEditing(null);
                setDraft(null);
              }}
            >
              Back to customers
            </Action>
          )}
          <Action
            disabled={!loaded}
            onClick={() => {
              setEditing({
                id: crypto.randomUUID(),
                code: nextCode(
                  "CUS-",
                  customers.map((c) => c.code),
                ),
                name: "",
                contact: "",
                address: "",
                phone: "",
                email: "",
                limit: 0,
                creditDays: 30,
                opening: 0,
                openingDueDate: "",
                status: "Active",
                reminders: true,
                notes: "",
              });
              setDraft(null);
            }}
          >
            Add Customer
          </Action>
        </div>
      </header>
      <Feedback error={error} notice={notice} />
      {editing ? (
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              const saved = await saveCustomer(editing);
              setCustomers(readCustomers());
              setSelected(saved.id);
              setEditing(null);
              setNotice("Customer saved. Invoice credit checks and due dates now use these terms.");
            });
          }}
        >
          <div className="grid gap-5 lg:grid-cols-2">
            <Panel title="Contact details">
              <div className="grid gap-4 sm:grid-cols-2">
                {(
                  [
                    ["code", "Customer code"],
                    ["name", "Customer / business name"],
                    ["contact", "Contact person"],
                    ["phone", "Phone"],
                    ["email", "Email"],
                    ["address", "Address"],
                  ] as const
                ).map(([key, label]) => (
                  <TextField
                    key={key}
                    label={label}
                    type={key === "email" ? "email" : "text"}
                    value={editing[key]}
                    required={key === "code" || key === "name"}
                    onChange={(e) => update({ [key]: e.target.value })}
                  />
                ))}
              </div>
              <SelectField
                label="Status"
                value={editing.status}
                onChange={(status) => update({ status: status as Customer["status"] })}
                options={["Active", "Inactive"]}
                required
              />
              <NotesField
                label="Notes"
                value={editing.notes}
                onChange={(notes) => update({ notes })}
              />
            </Panel>
            <Panel title="Credit & reminders">
              <div className="grid gap-4 sm:grid-cols-2">
                {(
                  [
                    ["limit", "Credit limit (LKR)"],
                    ["creditDays", "Credit period (days)"],
                    ["opening", "Opening balance (LKR)"],
                  ] as const
                ).map(([key, label]) => (
                  <TextField
                    key={key}
                    label={label}
                    type="number"
                    min={0}
                    max={key === "creditDays" ? 365 : 1e10}
                    step={key === "creditDays" ? 1 : 0.01}
                    required
                    value={editing[key]}
                    onChange={(e) =>
                      update({ [key]: e.target.value === "" ? NaN : Number(e.target.value) })
                    }
                  />
                ))}
                <TextField
                  label="Opening balance due date"
                  type="date"
                  value={editing.openingDueDate}
                  onChange={(e) => update({ openingDueDate: e.target.value })}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                The opening balance is the amount owed before invoices recorded here. It counts
                toward credit usage; add a due date to include it in overdue reminders.
              </p>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={editing.reminders}
                  onChange={(e) => update({ reminders: e.target.checked })}
                />
                Enable overdue reminder drafts
              </label>
              <p className="text-xs text-muted-foreground">
                New invoices calculate due dates from this credit period. Unpaid invoices cannot
                exceed the limit or credit period.
              </p>
            </Panel>
          </div>
          <div className="flex justify-end gap-2">
            <Action secondary onClick={() => setEditing(null)}>
              Cancel
            </Action>
            <Action type="submit" disabled={busy}>
              {busy ? "Saving…" : "Save Customer"}
            </Action>
          </div>
        </form>
      ) : customer && balance ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Outstanding", money(balance.outstanding)],
              ["Overdue", money(balance.overdue)],
              ["Credit available", money(balance.availableCredit)],
              ["Credit period", `${customer.creditDays} days`],
            ].map(([label, value]) => (
              <Panel key={label}>
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="text-xl font-extrabold">{value}</p>
              </Panel>
            ))}
          </div>
          <Panel title="Customer profile">
            <div className="flex flex-wrap justify-between gap-5">
              <div className="space-y-1 text-sm">
                <strong>
                  {customer.code} · {customer.name}
                </strong>
                <p>
                  {customer.contact} {customer.phone}
                </p>
                <p>{customer.email || "No email added"}</p>
                <p>{customer.address}</p>
                <p>
                  Credit limit: {money(customer.limit)} ·{" "}
                  <Status warning={customer.status !== "Active"}>{customer.status}</Status>
                </p>
                <p className="whitespace-pre-wrap text-muted-foreground">{customer.notes}</p>
              </div>
              <div className="flex flex-col gap-2">
                <Action onClick={() => setEditing(customer)}>Edit customer</Action>
                <Action
                  secondary
                  disabled={!customer.email || !customer.reminders || balance.overdue === 0}
                  onClick={() =>
                    run(() => setDraft(reminderDraft(customer, invoices, readCompany())))
                  }
                >
                  Prepare overdue reminder
                </Action>
                {statement && <DocumentActions data={statement} />}
              </div>
            </div>
            {balance.outstanding > customer.limit && (
              <p className="text-sm text-destructive">
                Credit limit exceeded by {money(balance.outstanding - customer.limit)}.
              </p>
            )}
            {customer.opening > 0 && !customer.openingDueDate && (
              <p className="text-xs text-muted-foreground">
                Opening balance has no due date and is not included in the overdue total.
              </p>
            )}
          </Panel>
          {draft && (
            <Panel title="Review overdue email">
              <TextField
                label="To"
                type="email"
                value={draft.to}
                onChange={(e) => setDraft({ ...draft, to: e.target.value })}
              />
              <TextField
                label="Subject"
                value={draft.subject}
                onChange={(e) => setDraft({ ...draft, subject: e.target.value })}
              />
              <NotesField
                label="Message"
                value={draft.body}
                onChange={(body) => setDraft({ ...draft, body })}
              />
              <div className="flex gap-2">
                <Action
                  onClick={() =>
                    run(async () => {
                      if (
                        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.to) ||
                        !draft.subject.trim() ||
                        !draft.body.trim()
                      )
                        throw new Error("Enter a valid email, subject and message.");
                      await logReminder(customer.id, draft);
                      setLogs(readReminderLog());
                      window.location.href = `mailto:${encodeURIComponent(draft.to)}?subject=${encodeURIComponent(draft.subject)}&body=${encodeURIComponent(draft.body)}`;
                      setNotice(
                        "Email draft opened in your email app. Delivery is not tracked; send it there.",
                      );
                    })
                  }
                >
                  Open in email app
                </Action>
                <Action secondary onClick={() => setDraft(null)}>
                  Close
                </Action>
              </div>
              <p className="text-xs text-muted-foreground">
                Review and send in your email app. Automatic sending is not configured.
              </p>
            </Panel>
          )}
          <Panel title="Invoices & payments">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-sm">
                <thead>
                  <tr>
                    {["Invoice", "Due", "Total", "Paid", "Balance", "Document"].map((h) => (
                      <th className="p-2" key={h}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {balance.sales.map((i) => (
                    <tr key={i.id} className="border-t border-border">
                      <td className="p-2">{i.number}</td>
                      <td className="p-2">
                        {i.dueDate}
                        {i.dueDate < todayDate() && totals(i).balance > 0 && (
                          <span className="block text-xs text-destructive">Overdue</span>
                        )}
                      </td>
                      <td className="p-2">{money(totals(i).total)}</td>
                      <td className="p-2">{money(i.paid)}</td>
                      <td className="p-2">{money(totals(i).balance)}</td>
                      <td className="p-2">
                        <DocumentActions data={invoiceDocument(i, readCatalog(), customer)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!balance.sales.length && (
                <p className="p-5 text-muted-foreground">No confirmed invoices yet.</p>
              )}
            </div>
          </Panel>
          <Panel title="Reminder history">
            {logs
              .filter((l) => l.customerId === customer.id)
              .reverse()
              .map((l) => (
                <div key={l.id} className="border-b border-border py-2 text-sm">
                  <strong>{l.subject}</strong>
                  <p className="text-xs text-muted-foreground">
                    {new Date(l.date).toLocaleString()} · {l.to} · {l.status}
                  </p>
                </div>
              ))}
            {!logs.some((l) => l.customerId === customer.id) && (
              <p className="text-sm text-muted-foreground">No reminder drafts prepared.</p>
            )}
          </Panel>
        </>
      ) : (
        <>
          <Panel>
            <div className="flex flex-wrap items-end gap-4">
              <div className="flex-1">
                <TextField
                  label="Search customers"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Name, code, email or phone"
                />
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={onlyOverdue}
                  onChange={(e) => setOnlyOverdue(e.target.checked)}
                />
                Overdue only
              </label>
            </div>
          </Panel>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {visible.map((c) => {
              const b = customerBalance(c, invoices);
              return (
                <Panel key={c.id}>
                  <div className="flex justify-between gap-2">
                    <div>
                      <p className="text-xs text-muted-foreground">{c.code}</p>
                      <h2 className="font-extrabold">{c.name}</h2>
                    </div>
                    <Status warning={b.overdue > 0}>{b.overdue > 0 ? "Overdue" : c.status}</Status>
                  </div>
                  <p className="text-sm text-muted-foreground">{c.email || "No email added"}</p>
                  <div className="space-y-1 text-sm">
                    <p>
                      Credit limit: <strong>{money(c.limit)}</strong> · {c.creditDays} days
                    </p>
                    <p>Outstanding: {money(b.outstanding)}</p>
                    <p className={b.overdue > 0 ? "text-destructive" : "text-muted-foreground"}>
                      Overdue: {money(b.overdue)}
                    </p>
                  </div>
                  <Action onClick={() => select(c.id)}>Open customer profile</Action>
                </Panel>
              );
            })}
          </div>
          {loaded && !visible.length && (
            <Panel>
              <p>No customers match your search.</p>
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
