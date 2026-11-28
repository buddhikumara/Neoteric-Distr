import { saveGoodsReceipt } from "@/lib/database-client";
import { GrnReturns } from "./GrnReturns";
import { readCatalog } from "@/lib/catalog";
import { ItemPicker } from "./ItemPicker";
import { ReceiptItemGrid } from "./DocumentItemGrids";
import { addReceiptItem } from "@/lib/item-picker";
import { useCatalog } from "@/hooks/use-catalog";
import { exportRows } from "@/lib/csv";
import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { type GoodsReceipt } from "@/lib/catalog";
import { money } from "@/lib/invoices";
import { receiptDocument } from "@/lib/documents";
import { DocumentActions } from "./DocumentActions";
import { Action, Feedback, NotesField, Panel, SelectField, Status, TextField } from "./CatalogUi";

function fresh(): GoodsReceipt {
  const d = new Date();
  return {
    id: crypto.randomUUID(),
    number: "Assigned on save",
    date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`,
    supplierId: "",
    supplierInvoice: "",
    warehouse: "Main Warehouse",
    status: "Draft",
    notes: "",
    lines: [],
  };
}
export function GoodsReceipts({ create = false }: { create?: boolean }) {
  const { catalog, setCatalog, error, notice, setNotice, run } = useCatalog();
  const [receipt, setReceipt] = useState<GoodsReceipt | null>(null);
  const [query, setQuery] = useState("");
  useEffect(() => {
    if (create) setReceipt(fresh());
  }, [create]);
  if (!catalog)
    return (
      <>
        <Feedback error={error} notice={notice} />
        {!error && <p>Loading goods receipts…</p>}
      </>
    );
  const update = (patch: Partial<GoodsReceipt>) => {
    if (receipt) setReceipt({ ...receipt, ...patch });
  };
  const total = (r: GoodsReceipt) =>
    r.lines.reduce((sum, l) => sum + Math.round(l.cost * l.quantity * 100) / 100, 0);
  const save = (post: boolean) => {
    if (receipt)
      run(async () => {
        const data = await saveGoodsReceipt(receipt, post);
        setCatalog(data);
        setReceipt(data.receipts.find((r) => r.id === receipt.id) ?? null);
        setNotice(
          post
            ? "GRN posted. Received quantities are now available in stock and invoices."
            : "Draft saved. Stock has not changed.",
        );
      });
  };
  const visible = catalog.receipts.filter((r) =>
    `${r.number} ${r.supplierInvoice} ${catalog.suppliers.find((s) => s.id === r.supplierId)?.name}`
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold">{receipt ? "Goods Received Note" : "GRNs"}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Receive products from registered suppliers and update stock.
          </p>
        </div>
        <div className="flex gap-2">
          {receipt && (
            <Action secondary onClick={() => setReceipt(null)}>
              Back to GRNs
            </Action>
          )}
          <Action
            onClick={() => {
              setReceipt(fresh());
              setNotice("");
            }}
          >
            <Plus size={14} />
            New GRN
          </Action>
        </div>
      </header>
      <Feedback error={error} notice={notice} />
      {receipt?.status === "Posted" && <DocumentActions data={receiptDocument(receipt, catalog)} />}
      {receipt ? (
        <>
          <Panel title={receipt.number}>
            <Status warning={receipt.status === "Draft"}>{receipt.status}</Status>
            <fieldset disabled={receipt.status === "Posted"} className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <TextField
                  label="Receipt date"
                  type="date"
                  value={receipt.date}
                  onChange={(e) => update({ date: e.target.value })}
                  required
                />
                <SelectField
                  label="Supplier"
                  value={receipt.supplierId}
                  onChange={(supplierId) => update({ supplierId })}
                  options={catalog.suppliers
                    .filter((s) => s.status === "Active" || s.id === receipt.supplierId)
                    .map((s) => ({ value: s.id, label: s.name }))}
                  required
                />
                <TextField
                  label="Supplier invoice reference"
                  value={receipt.supplierInvoice}
                  onChange={(e) => update({ supplierInvoice: e.target.value })}
                  required
                />
                <SelectField
                  label="Warehouse"
                  value={receipt.warehouse}
                  onChange={(warehouse) => update({ warehouse, lines: [] })}
                  options={catalog.references.warehouses}
                  required
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Enter purchase costs in LKR. Changing the warehouse clears the item lines. Supplier
                currency and credit terms are reference details; this GRN records stock quantities
                and local costs.
              </p>
              {receipt.status === "Draft" && (
                <ItemPicker
                  key={`${receipt.id}:${receipt.warehouse}`}
                  items={catalog.items}
                  warehouse={receipt.warehouse}
                  mode="receipt"
                  onAdd={(item, quantity) => setReceipt(addReceiptItem(receipt, item, quantity))}
                />
              )}
              <ReceiptItemGrid receipt={receipt} items={catalog.items} onChange={setReceipt} />
              <NotesField
                label="Notes"
                value={receipt.notes}
                onChange={(notes) => update({ notes })}
              />
            </fieldset>
            <p className="text-right text-xl font-extrabold">Total: {money(total(receipt))}</p>
          </Panel>
          {receipt.status === "Draft" && (
            <div className="flex justify-end gap-3">
              <Action secondary onClick={() => save(false)}>
                Save Draft
              </Action>
              <Action onClick={() => save(true)}>Post & Receive Stock</Action>
            </div>
          )}
          {receipt.status === "Posted" && (
            <GrnReturns
              key={receipt.id}
              receipt={receipt}
              catalog={catalog}
              onSaved={(saved) => {
                setReceipt(saved);
                setCatalog(readCatalog());
              }}
            />
          )}
        </>
      ) : (
        <>
          <Panel>
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex-1">
                <TextField
                  label="Search GRNs"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Number, supplier or invoice reference"
                />
              </div>
              <Action
                secondary
                onClick={() =>
                  exportRows("goods-receipts.csv", [
                    [
                      "GRN",
                      "Date",
                      "Supplier",
                      "Supplier invoice",
                      "Warehouse",
                      "Total LKR",
                      "Status",
                    ],
                    ...visible.map((r) => [
                      r.number,
                      r.date,
                      catalog.suppliers.find((s) => s.id === r.supplierId)?.name ?? "",
                      r.supplierInvoice,
                      r.warehouse,
                      total(r),
                      r.status,
                    ]),
                  ])
                }
              >
                Export CSV
              </Action>
            </div>
          </Panel>
          <Panel>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-sm">
                <thead>
                  <tr>
                    {[
                      "GRN",
                      "Date",
                      "Supplier",
                      "Reference",
                      "Warehouse",
                      "Total",
                      "Status",
                      "Action",
                    ].map((h) => (
                      <th key={h} className="p-3 text-xs text-muted-foreground">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visible.map((r) => (
                    <tr key={r.id} className="border-t border-border">
                      <td className="p-3 font-bold">{r.number}</td>
                      <td className="p-3">{r.date}</td>
                      <td className="p-3">
                        {catalog.suppliers.find((s) => s.id === r.supplierId)?.name}
                      </td>
                      <td className="p-3">{r.supplierInvoice}</td>
                      <td className="p-3">{r.warehouse}</td>
                      <td className="p-3">{money(total(r))}</td>
                      <td className="p-3">
                        <Status warning={r.status === "Draft"}>{r.status}</Status>
                      </td>
                      <td className="p-3">
                        <Action secondary onClick={() => setReceipt(r)}>
                          {r.status === "Draft" ? "Edit" : "View"}
                        </Action>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {visible.length === 0 && (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  No goods receipts found. Create a GRN to receive stock.
                </p>
              )}
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}
