import { useState } from "react";
import { useCatalog } from "@/hooks/use-catalog";
import { readCatalog, grnReturnAmount } from "@/lib/catalog";
import { money } from "@/lib/invoices";
import { grnReturnDocument } from "@/lib/documents";
import { GrnReturns } from "./GrnReturns";
import { DocumentActions } from "./DocumentActions";
import { Action, Feedback, Panel, SelectField, TextField } from "./CatalogUi";

export function GrnReturnNotes() {
  const { catalog, setCatalog, error, notice } = useCatalog();
  const [selected, setSelected] = useState("");
  const [query, setQuery] = useState("");
  if (!catalog) return <Feedback error={error} notice={notice} />;
  const posted = catalog.receipts.filter((r) => r.status === "Posted");
  const receipt = posted.find((r) => r.id === selected);
  const entries = posted
    .flatMap((r) => (r.returns ?? []).map((entry) => ({ receipt: r, entry })))
    .filter(({ receipt: r, entry }) =>
      `${entry.number} ${r.number} ${catalog.suppliers.find((s) => s.id === r.supplierId)?.name} ${entry.reason}`
        .toLowerCase()
        .includes(query.toLowerCase()),
    )
    .sort(
      (a, b) =>
        b.entry.date.localeCompare(a.entry.date) || b.entry.number.localeCompare(a.entry.number),
    );
  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-extrabold">GRN Return Notes</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          View supplier returns or select a posted GRN to create a return note.
        </p>
      </header>
      <Feedback error={error} notice={notice} />
      <Panel title="Select original GRN">
        <SelectField
          label="Posted GRN"
          value={selected}
          onChange={setSelected}
          options={posted.map((r) => ({
            value: r.id,
            label: `${r.number} — ${catalog.suppliers.find((s) => s.id === r.supplierId)?.name ?? r.supplierId}`,
          }))}
        />
        {!posted.length && (
          <p className="text-sm">Post a goods received note in GRNs before creating a return.</p>
        )}
      </Panel>
      {receipt && (
        <GrnReturns
          key={receipt.id}
          receipt={receipt}
          catalog={catalog}
          onSaved={() => setCatalog(readCatalog())}
        />
      )}
      <Panel title="Saved return notes">
        <TextField
          label="Search return notes"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Return number, GRN, supplier or reason"
        />
        {entries.map(({ receipt: r, entry }) => (
          <div key={entry.id} className="space-y-2 border-t py-3">
            <p className="font-bold">
              {entry.number} · {entry.date} · {money(grnReturnAmount(r, entry))}
            </p>
            <p className="text-sm">
              {r.number} · {catalog.suppliers.find((s) => s.id === r.supplierId)?.name}
            </p>
            <p className="text-sm whitespace-pre-wrap">{entry.reason}</p>
            <div className="flex flex-wrap gap-2">
              <Action secondary onClick={() => setSelected(r.id)}>
                View original GRN returns
              </Action>
              <DocumentActions data={grnReturnDocument(r, entry, catalog)} />
            </div>
          </div>
        ))}
        {!entries.length && (
          <p className="py-5 text-sm text-muted-foreground">No GRN return notes found.</p>
        )}
      </Panel>
    </div>
  );
}
