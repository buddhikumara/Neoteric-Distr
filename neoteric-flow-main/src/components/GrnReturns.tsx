import { useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import {
  type Catalog,
  type GoodsReceipt,
  grnReturnable,
  grnReturnAmount,
  supplierReceiptBalance,
} from "@/lib/catalog";
import { recordGrnReturn } from "@/lib/database-client";
import { todayDate } from "@/lib/company";
import { money } from "@/lib/invoices";
import { grnReturnDocument } from "@/lib/documents";
import { Action, Feedback, NotesField, Panel, TextField } from "./CatalogUi";
import { DocumentActions } from "./DocumentActions";

export function GrnReturns({
  receipt,
  catalog,
  onSaved,
}: {
  receipt: GoodsReceipt;
  catalog: Catalog;
  onSaved: (receipt: GoodsReceipt) => void;
}) {
  const actor = useAuth();
  const [editing, setEditing] = useState(false);
  const [id, setId] = useState(() => crypto.randomUUID());
  const [date, setDate] = useState(todayDate());
  const [reason, setReason] = useState("");
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const balance = supplierReceiptBalance(receipt);
  const save = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const saved = await recordGrnReturn(receipt.id, {
        id,
        date,
        reason,
        lines: receipt.lines
          .filter((l) => quantities[l.id] && quantities[l.id] !== "0")
          .map((l) => ({ lineId: l.id, quantity: Number(quantities[l.id]) })),
      });
      onSaved(saved);
      setEditing(false);
      setQuantities({});
      setReason("");
      setId(crypto.randomUUID());
      setNotice("GRN return note posted. Stock and supplier balance updated.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save GRN return.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel title="GRN return notes">
      <Feedback error={error} notice={notice} />
      <p className="text-sm">
        Returned: {money(balance.returned)} ·{" "}
        {balance.balance < 0 ? "Supplier credit" : "Outstanding"}:{" "}
        {money(Math.abs(balance.balance))}
      </p>
      <p className="text-sm text-muted-foreground">
        Return goods to this supplier at the original GRN cost. Stock is reduced at its current
        average cost. Any overpayment remains a supplier credit; no cash refund is recorded.
      </p>
      {(receipt.returns ?? []).map((entry) => (
        <div key={entry.id} className="space-y-2 border-t py-3">
          <p className="font-bold">
            {entry.number} · {entry.date} · {money(grnReturnAmount(receipt, entry))}
          </p>
          <p className="text-sm whitespace-pre-wrap">{entry.reason}</p>
          <DocumentActions data={grnReturnDocument(receipt, entry, catalog)} />
        </div>
      ))}
      {!editing &&
        actor.role !== "viewer" &&
        receipt.lines.some((l) => grnReturnable(receipt, l.id) > 0) && (
          <Action
            secondary
            onClick={() => {
              setEditing(true);
              setNotice("");
            }}
          >
            New GRN return note
          </Action>
        )}
      {editing && (
        <fieldset disabled={busy} className="space-y-4">
          <TextField
            label="Return date"
            type="date"
            min={receipt.date}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  <th className="p-2">Item</th>
                  <th className="p-2">Returnable</th>
                  <th className="p-2">Unit cost</th>
                  <th className="p-2">Return quantity</th>
                </tr>
              </thead>
              <tbody>
                {receipt.lines.map((line) => (
                  <tr key={line.id} className="border-t">
                    <td className="p-2">
                      {line.productName ??
                        catalog.items.find((i) => i.id === line.productId)?.name ??
                        line.productId}
                    </td>
                    <td className="p-2">{grnReturnable(receipt, line.id)}</td>
                    <td className="p-2">{money(line.cost)}</td>
                    <td className="p-2">
                      <TextField
                        label={`Return quantity for ${line.productName ?? line.productId}`}
                        type="number"
                        min="0"
                        max={grnReturnable(receipt, line.id)}
                        step="1"
                        value={quantities[line.id] ?? ""}
                        onChange={(e) =>
                          setQuantities({ ...quantities, [line.id]: e.target.value })
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <NotesField label="Return reason" value={reason} onChange={setReason} />
          <div className="flex gap-2">
            <Action onClick={() => void save()}>
              {busy ? "Posting…" : "Post return & reduce stock"}
            </Action>
            <Action secondary onClick={() => setEditing(false)}>
              Cancel
            </Action>
          </div>
        </fieldset>
      )}
    </Panel>
  );
}
