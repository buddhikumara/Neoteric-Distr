import { useFeedback } from "@/hooks/use-feedback";
import { useState } from "react";
import { type Catalog, bulkItemPatchSchema } from "@/lib/catalog";
import { bulkUpdateItems } from "@/lib/database-client";
import { useAuth } from "@/hooks/use-auth";
import { Action, Panel } from "./CatalogUi";
export function ItemBulkUpdate({
  catalog,
  onSaved,
}: {
  catalog: Catalog;
  onSaved: (catalog: Catalog) => void;
}) {
  const user = useAuth();
  const [patches, setPatches] = useState<ReturnType<typeof bulkItemPatchSchema.parse>[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useFeedback(error, notice);
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (exception) {
      setError(exception instanceof Error ? exception.message : "Unable to process workbook.");
    } finally {
      setBusy(false);
    }
  };
  if (user.role === "viewer") return null;
  return (
    <Panel title="Excel bulk update">
      <p className="text-sm text-muted-foreground">
        Download existing items, edit values in Excel, then upload the .xlsx file. Match by code;
        blank cells keep existing values. Use [CLEAR] for barcode, description or subcategory.
        Maximum 1000 rows / 5 MB.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Action
          secondary
          disabled={busy}
          onClick={() =>
            void run(async () => {
              const { itemWorkbook } = await import("@/lib/item-excel");
              const buffer = await itemWorkbook(catalog.items);
              const url = URL.createObjectURL(
                new Blob([new Uint8Array(buffer)], {
                  type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                }),
              );
              const link = document.createElement("a");
              link.href = url;
              link.download = "item-bulk-update.xlsx";
              link.click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
            })
          }
        >
          Download Excel template
        </Action>
        <label className="text-sm font-bold">
          Upload edited Excel
          <input
            className="mt-1 block max-w-full text-sm"
            type="file"
            accept=".xlsx"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              setPatches([]);
              if (!file) return;
              void run(async () => {
                if (!file.name.toLowerCase().endsWith(".xlsx") || file.size > 5 * 1024 * 1024)
                  throw new Error("Choose an .xlsx file smaller than 5 MB.");
                const { parseItemWorkbook } = await import("@/lib/item-excel");
                const result = await parseItemWorkbook(await file.arrayBuffer(), catalog.items);
                setPatches(result);
                if (!result.length) setNotice("No changes found.");
              });
            }}
          />
        </label>
      </div>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {!!patches.length && (
        <>
          <p className="font-bold">Review {patches.length} item updates</p>
          <div className="max-h-80 overflow-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr>
                  <th className="p-2">Item code</th>
                  <th className="p-2">Field</th>
                  <th className="p-2">Current</th>
                  <th className="p-2">New</th>
                </tr>
              </thead>
              <tbody>
                {patches.flatMap((patch) =>
                  Object.entries(patch.changes).map(([field, value]) => (
                    <tr key={`${patch.code}:${field}`} className="border-t">
                      <td className="p-2">{patch.code}</td>
                      <td className="p-2">{field}</td>
                      <td className="p-2">
                        {String(
                          catalog.items.find((item) => item.code === patch.code)?.[
                            field as keyof Catalog["items"][number]
                          ] ?? "",
                        )}
                      </td>
                      <td className="p-2">{String(value) || "(clear)"}</td>
                    </tr>
                  )),
                )}
              </tbody>
            </table>
          </div>
          <Action
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const result = await bulkUpdateItems(patches);
                onSaved(result);
                setNotice(`${patches.length} items updated successfully.`);
                setPatches([]);
              })
            }
          >
            {busy ? "Processing..." : "Apply all updates"}
          </Action>
          <Action secondary disabled={busy} onClick={() => setPatches([])}>
            Cancel preview
          </Action>
        </>
      )}
    </Panel>
  );
}
