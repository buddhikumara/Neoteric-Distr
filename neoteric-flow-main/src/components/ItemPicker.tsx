import { useId, useRef, useState } from "react";
import { Search } from "lucide-react";
import type { Item } from "@/lib/catalog";
import { searchItems, resolveTypedItem } from "@/lib/item-picker";
import { money } from "@/lib/invoices";
import { Action, TextField, control } from "./CatalogUi";

export function ItemPicker({
  items,
  warehouse,
  onAdd,
  mode = "invoice",
  availableQuantity,
  customerType,
}: {
  items: Item[];
  warehouse: string;
  onAdd: (item: Item, quantity: number) => void;
  mode?: "invoice" | "receipt";
  customerType?: "Retail" | "Wholesale";
  availableQuantity?: (item: Item) => number;
}) {
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const matches = searchItems(items, warehouse, query);
  const visible = matches.slice(0, 20);
  const selected = matches.find((p) => p.id === selectedId);
  const add = (item: Item | undefined) => {
    setError("");
    setNotice("");
    if (!item) {
      setError("Select a matching item, or enter its complete name, barcode or item code.");
      setOpen(true);
      return;
    }
    try {
      onAdd(item, quantity);
      setNotice(`${quantity} × ${item.name} added to the grid.`);
      setQuery("");
      setSelectedId("");
      setQuantity(1);
      setOpen(false);
      searchRef.current?.focus();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add item.");
    }
  };
  return (
    <section
      className="space-y-3 rounded-lg border border-primary/20 bg-muted/30 p-4"
      aria-label="Add items to grid"
    >
      <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_110px_auto]">
        <div className="relative">
          <label htmlFor={`${listId}-input`} className="mb-1.5 block text-xs font-bold">
            Search item name, barcode or item code
          </label>
          <div className="relative">
            <Search className="absolute left-3 top-3 text-muted-foreground" size={16} />
            <input
              id={`${listId}-input`}
              ref={searchRef}
              className={`${control} pl-9`}
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={open}
              aria-controls={listId}
              aria-activedescendant={open && selected ? `${listId}-${selected.id}` : undefined}
              value={query}
              placeholder="Type a name / code, or scan a barcode…"
              autoComplete="off"
              onFocus={() => setOpen(true)}
              onBlur={(e) => {
                if (
                  !e.relatedTarget ||
                  !e.currentTarget.parentElement?.parentElement?.contains(e.relatedTarget)
                )
                  setOpen(false);
              }}
              onChange={(e) => {
                setQuery(e.target.value);
                setSelectedId("");
                setOpen(true);
                setError("");
                setNotice("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  setOpen(false);
                }
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault();
                  setOpen(true);
                  const index = visible.findIndex((p) => p.id === selectedId);
                  const next =
                    e.key === "ArrowDown"
                      ? (index + 1) % Math.max(visible.length, 1)
                      : index <= 0
                        ? visible.length - 1
                        : index - 1;
                  setSelectedId(visible[next]?.id ?? "");
                }
                if (e.key === "Enter") {
                  e.preventDefault();
                  add(selected ?? resolveTypedItem(matches, query));
                }
              }}
            />
          </div>
          {open && (
            <div
              className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-border bg-card shadow-lg"
              id={listId}
              role="listbox"
              aria-label="Matching items"
            >
              {visible.map((p) => (
                <div
                  key={p.id}
                  id={`${listId}-${p.id}`}
                  role="option"
                  aria-selected={selectedId === p.id}
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setSelectedId(p.id);
                    setOpen(false);
                    setError("");
                  }}
                  className={`flex cursor-pointer items-center gap-3 border-b border-border px-3 py-2 text-sm last:border-0 ${selectedId === p.id ? "bg-primary/10" : "hover:bg-muted"}`}
                >
                  {p.image && (
                    <img src={p.image} alt="" className="h-10 w-12 rounded object-contain" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="font-bold">{p.name}</p>
                    <p className="break-words text-[11px] text-muted-foreground">
                      {p.code} · {p.sku}
                      {p.barcode ? ` · Barcode: ${p.barcode}` : ""}
                    </p>
                  </div>
                  <div className="text-right text-xs">
                    <strong>
                      {money(
                        mode === "receipt"
                          ? p.cost
                          : customerType === "Wholesale"
                            ? p.wholesale
                            : p.price,
                      )}
                    </strong>
                    {availableQuantity && (
                      <p>
                        {availableQuantity(p)} {p.unit} available
                      </p>
                    )}
                  </div>
                </div>
              ))}
              {!visible.length && (
                <p className="p-4 text-sm text-muted-foreground">
                  No matching active items in {warehouse}. Register the item in Items first.
                </p>
              )}
              {matches.length > 20 && (
                <p className="p-2 text-xs text-muted-foreground">
                  Showing the first 20 matches. Type more to narrow the search.
                </p>
              )}
            </div>
          )}
        </div>
        <TextField
          label="Quantity to add"
          type="number"
          min={1}
          max={1e6}
          step={1}
          value={quantity}
          onChange={(e) => setQuantity(e.target.value === "" ? NaN : Number(e.target.value))}
        />
        <Action onClick={() => add(selected ?? resolveTypedItem(matches, query))}>
          Add to Grid
        </Action>
      </div>
      {selected && (
        <p className="text-xs font-bold">
          Selected: {selected.name} · {selected.code}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Select a result and click Add to Grid. An exact barcode or item-code match can be added with
        Enter. Added rows are included when you save and print this document.
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm text-success">
          {notice}
        </p>
      )}
    </section>
  );
}
