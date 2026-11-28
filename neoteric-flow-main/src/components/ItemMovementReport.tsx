import { useState } from "react";
import type { Catalog } from "@/lib/catalog";
import type { Invoice } from "@/lib/invoices";
import { itemMovements } from "@/lib/item-movements";
import { todayDate } from "@/lib/company";
import { exportRows } from "@/lib/csv";
import { reportDocument } from "@/lib/documents";
import { DocumentActions } from "./DocumentActions";
import { Action, Panel, SelectField, TextField } from "./CatalogUi";

export function ItemMovementReport({
  catalog,
  invoices,
  itemId,
}: {
  catalog: Catalog;
  invoices: Invoice[];
  itemId?: string;
}) {
  const [selected, setSelected] = useState(itemId || "");
  const [warehouse, setWarehouse] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState(todayDate());
  const [includeInactive, setIncludeInactive] = useState(!!itemId);
  const valid = !from || !to || from <= to;
  const movements = valid
    ? itemMovements(catalog, invoices, {
        itemId: itemId || selected,
        warehouse,
        from,
        to,
        includeInactive,
      })
    : [];
  const columns = [
    "Item code",
    "Item",
    "Warehouse",
    "Date",
    "Document",
    "Movement",
    "Status",
    "In",
    "Out",
    "Balance",
  ];
  const rows = movements.map((m) => [
    m.code,
    m.name,
    m.warehouse,
    m.date || "Undated",
    m.reference,
    m.kind,
    m.status,
    m.incoming,
    m.outgoing,
    m.balance,
  ]);
  const document = reportDocument(itemId ? "Item history" : "Item movement report", columns, rows, [
    `${from || "Beginning"} to ${to || "Latest"}`,
  ]);
  document.notes =
    "Reconstructed from current documents, ordered by document date and number. Drafts and void invoices have no stock effect. Earlier revisions and original cancellation movements are not retained as an audit trail.";
  return (
    <Panel title={itemId ? "Item history" : "Item movement report"}>
      <div className="grid gap-3 sm:grid-cols-2">
        {!itemId && (
          <SelectField
            label="Item"
            value={selected}
            onChange={setSelected}
            options={catalog.items.map((i) => ({ value: i.id, label: `${i.code} · ${i.name}` }))}
            placeholder="All items"
          />
        )}
        {!itemId && (
          <SelectField
            label="Warehouse"
            value={warehouse}
            onChange={setWarehouse}
            options={catalog.references.warehouses}
            placeholder="All warehouses"
          />
        )}
        <TextField
          label="From date"
          type="date"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
        <TextField label="To date" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={includeInactive}
          onChange={(e) => setIncludeInactive(e.target.checked)}
        />
        Include drafts and void documents (no stock effect)
      </label>
      <p className="text-xs text-muted-foreground">{document.notes}</p>
      {!valid ? (
        <p role="alert">From date must be before or equal to To date.</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <DocumentActions data={document} />
            <Action secondary onClick={() => exportRows("item-movements.csv", [columns, ...rows])}>
              Export CSV
            </Action>
          </div>
          <div className="space-y-3 md:hidden">
            {movements.map((m, index) => (
              <article key={index} className="rounded-xl border p-3 text-sm">
                <strong>
                  {m.code} · {m.name}
                </strong>
                <p>
                  {m.date || "Opening"} · {m.reference}
                </p>
                <p>
                  {m.kind} · {m.status}
                </p>
                <p>
                  In: {m.incoming} · Out: {m.outgoing} · Balance: {m.balance}
                </p>
              </article>
            ))}
          </div>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-xs">
              <thead>
                <tr>
                  {columns.map((c) => (
                    <th key={c} className="p-2">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={i} className="border-t">
                    {row.map((v, j) => (
                      <td key={j} className="p-2">
                        {v}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!rows.length && <p>No items match these filters.</p>}
        </>
      )}
    </Panel>
  );
}
