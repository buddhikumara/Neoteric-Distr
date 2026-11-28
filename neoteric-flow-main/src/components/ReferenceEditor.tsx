import { useFeedback } from "@/hooks/use-feedback";
import { addReference, renameCategory } from "@/lib/database-client";
import { useState } from "react";
import { type Catalog, type References } from "@/lib/catalog";
import { Action, Panel, SelectField, TextField } from "./CatalogUi";

export function ReferenceEditor({
  catalog,
  onSave,
}: {
  catalog: Catalog;
  onSave: (catalog: Catalog) => void;
}) {
  const [kind, setKind] = useState<keyof References>("categories");
  const [value, setValue] = useState("");
  const [category, setCategory] = useState("");
  const [editing, setEditing] = useState<{ name: string; parent: string } | null>(null);
  const [error, setError] = useState("");
  useFeedback(error);
  const labels: Record<keyof References, string> = {
    categories: "Categories",
    subcategories: "Subcategories",
    brands: "Brands",
    units: "Units",
    warehouses: "Warehouses",
    countries: "Countries",
    currencies: "Currencies",
    paymentTerms: "Payment terms",
  };
  const rows =
    kind === "subcategories"
      ? catalog.references.subcategories
          .filter((s) => !category || s.category === category)
          .map((s) => ({ name: s.name, parent: s.category }))
      : catalog.references[kind].map((name) => ({ name, parent: "" }));
  return (
    <Panel title="Categories & dropdown values">
      <p className="text-xs text-muted-foreground">
        Add categories and subcategories here. Renaming updates all linked items, keeping their
        classifications connected.
      </p>
      <form
        className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            const data =
              editing && (kind === "categories" || kind === "subcategories")
                ? await renameCategory(kind, editing.name, value, editing.parent)
                : await addReference(kind, value, category);
            onSave(data);
            if (editing && kind === "categories" && category === editing.name)
              setCategory(value.trim());
            setValue("");
            setEditing(null);
            setError("");
          } catch (err) {
            setError(err instanceof Error ? err.message : "Unable to save value.");
          }
        }}
      >
        <SelectField
          label="Dropdown"
          value={kind}
          onChange={(v) => {
            setKind(v as keyof References);
            setEditing(null);
            setValue("");
            setError("");
          }}
          options={Object.entries(labels).map(([value, label]) => ({ value, label }))}
          required
        />
        {kind === "subcategories" && (
          <SelectField
            label="Parent category"
            value={category}
            onChange={(v) => {
              setCategory(v);
              setEditing(null);
              setValue("");
            }}
            options={catalog.references.categories}
            required
            disabled={!!editing}
          />
        )}
        <TextField
          label={editing ? "Updated name" : "New name"}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          required
          maxLength={200}
        />
        <Action type="submit">{editing ? "Save changes" : "Add value"}</Action>
      </form>
      {editing && (
        <Action
          secondary
          onClick={() => {
            setEditing(null);
            setValue("");
          }}
        >
          Cancel edit
        </Action>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((row) => (
          <div
            key={`${row.parent}/${row.name}`}
            className="flex items-center justify-between gap-3 rounded-lg bg-muted p-3"
          >
            <div className="text-xs">
              <strong>{row.name}</strong>
              {row.parent && <p className="mt-1 text-muted-foreground">{row.parent}</p>}
            </div>
            {(kind === "categories" || kind === "subcategories") && (
              <Action
                secondary
                onClick={() => {
                  setEditing(row);
                  setValue(row.name);
                  if (row.parent) setCategory(row.parent);
                }}
              >
                Edit
              </Action>
            )}
          </div>
        ))}
      </div>
    </Panel>
  );
}
