import { useState } from "react";
import type { Catalog, Item } from "@/lib/catalog";
import { saveItem } from "@/lib/database-client";
import { Action, SelectField, TextField } from "./CatalogUi";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "./ui/dialog";

export function QuickItemDialog({
  item,
  onClose,
  onSaved,
}: {
  item: Item;
  onClose: () => void;
  onSaved: (catalog: Catalog) => void;
}) {
  const [draft, setDraft] = useState({ ...item });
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
          <DialogTitle>Quick edit item</DialogTitle>
          <DialogDescription>{item.code} — Update item details and prices.</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            if (busy) return;
            setBusy(true);
            setError("");
            try {
              onSaved(await saveItem(draft));
            } catch (exception) {
              setError(exception instanceof Error ? exception.message : "Unable to save item.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <fieldset disabled={busy} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              {(
                [
                  ["name", "Item name"],
                  ["sku", "SKU"],
                  ["barcode", "Barcode"],
                ] as const
              ).map(([key, label]) => (
                <TextField
                  key={key}
                  label={label}
                  required={key !== "barcode"}
                  value={draft[key]}
                  onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
                />
              ))}
              {(
                [
                  ["cost", "Cost"],
                  ["price", "Retail price"],
                  ["wholesale", "Wholesale price"],
                  ["reseller", "Reseller price"],
                  ["reorder", "Reorder level"],
                ] as const
              ).map(([key, label]) => (
                <TextField
                  key={key}
                  label={label}
                  type="number"
                  required
                  min={0}
                  step={key === "reorder" ? 1 : 0.01}
                  value={Number.isNaN(draft[key]) ? "" : draft[key]}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      [key]: event.target.value === "" ? NaN : Number(event.target.value),
                    })
                  }
                />
              ))}
              <SelectField
                label="Status"
                value={draft.status}
                options={["Active", "Inactive"]}
                onChange={(status) => setDraft({ ...draft, status: status as Item["status"] })}
              />
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <div className="flex gap-2">
              <Action type="submit">{busy ? "Saving..." : "Save item"}</Action>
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
