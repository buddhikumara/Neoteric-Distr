import { useState } from "react";
import { nextCode } from "@/lib/catalog";
import { readCustomers, type Customer } from "@/lib/customers";
import { saveCustomer } from "@/lib/database-client";
import { Action, TextField } from "./CatalogUi";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "./ui/dialog";

export function QuickCustomerDialog({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: (customer: Customer) => void;
}) {
  const [draft, setDraft] = useState<Customer>(() => ({
    id: crypto.randomUUID(),
    code: nextCode(
      "CUS-",
      readCustomers().map((customer) => customer.code),
    ),
    name: "",
    contact: "",
    phone: "",
    email: "",
    address: "",
    limit: 0,
    creditDays: 30,
    opening: 0,
    openingDueDate: "",
    status: "Active",
    reminders: true,
    notes: "",
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add customer</DialogTitle>
          <DialogDescription>Save a new customer and select them for this order.</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            if (busy) return;
            setBusy(true);
            setError("");
            try {
              onSaved(await saveCustomer(draft));
            } catch (exception) {
              setError(exception instanceof Error ? exception.message : "Unable to save customer.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <fieldset disabled={busy} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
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
                  value={draft[key]}
                  required={key === "code" || key === "name"}
                  type={key === "email" ? "email" : "text"}
                  onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
                />
              ))}
              <TextField
                label="Credit days"
                type="number"
                min={0}
                max={365}
                step={1}
                required
                value={draft.creditDays}
                onChange={(event) => setDraft({ ...draft, creditDays: Number(event.target.value) })}
              />
              <TextField
                label="Credit limit"
                type="number"
                min={0}
                step={0.01}
                required
                value={draft.limit}
                onChange={(event) => setDraft({ ...draft, limit: Number(event.target.value) })}
              />
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <div className="flex gap-2">
              <Action type="submit">{busy ? "Saving..." : "Save and select customer"}</Action>
              <Action secondary onClick={onClose}>
                Cancel
              </Action>
            </div>
          </fieldset>
        </form>
      </DialogContent>
    </Dialog>
  );
}
