import type { Item, GoodsReceipt } from "@/lib/catalog";
import { money, lineTotal, totals, type Invoice } from "@/lib/invoices";
import { Action, control } from "./CatalogUi";

function ProductCell({
  item,
  fallback,
  snapshot,
}: {
  item: Item | undefined;
  fallback: string;
  snapshot?:
    | {
        productName?: string | undefined;
        productCode?: string | undefined;
        productBarcode?: string | undefined;
      }
    | undefined;
}) {
  const barcode = snapshot?.productBarcode ?? item?.barcode;
  return (
    <div className="flex min-w-48 items-center gap-3">
      {item?.image && (
        <img
          src={item.image}
          alt=""
          className="h-12 w-14 shrink-0 rounded bg-muted object-contain"
        />
      )}
      <div>
        <p className="font-bold">{snapshot?.productName ?? item?.name ?? fallback}</p>
        <p className="text-xs text-muted-foreground">
          {snapshot?.productCode ?? item?.code}
          {barcode ? ` · Barcode: ${barcode}` : ""}
        </p>
      </div>
    </div>
  );
}
export function InvoiceItemGrid({
  invoice,
  items,
  onChange,
}: {
  invoice: Invoice;
  items: Item[];
  onChange: (invoice: Invoice) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <div className="space-y-3 p-3 md:hidden">
        {invoice.lines.map((line, index) => (
          <article className="space-y-3 rounded-xl border p-3" key={line.id}>
            <ProductCell
              item={items.find((item) => item.id === line.productId)}
              fallback={line.productName ?? line.productId}
            />
            <div className="grid grid-cols-2 gap-3">
              {(["quantity", "price", "discount"] as const).map((key) => (
                <label className="text-xs font-bold" key={key}>
                  {key === "price" ? "Unit price" : key === "quantity" ? "Quantity" : "Discount %"}
                  <input
                    className={`${control} min-h-12`}
                    aria-label={`Mobile ${key} ${index + 1}`}
                    type="number"
                    inputMode={key === "quantity" ? "numeric" : "decimal"}
                    min={key === "quantity" ? 1 : 0}
                    max={key === "discount" ? 100 : undefined}
                    step={key === "quantity" ? 1 : 0.01}
                    value={Number.isNaN(line[key]) ? "" : line[key]}
                    onChange={(event) =>
                      onChange({
                        ...invoice,
                        lines: invoice.lines.map((row) =>
                          row.id === line.id
                            ? {
                                ...row,
                                [key]: event.target.value === "" ? NaN : Number(event.target.value),
                              }
                            : row,
                        ),
                      })
                    }
                  />
                </label>
              ))}
              <p className="self-end py-3 font-bold">{money(lineTotal(line))}</p>
            </div>
            <Action
              secondary
              onClick={() =>
                onChange({ ...invoice, lines: invoice.lines.filter((row) => row.id !== line.id) })
              }
            >
              Remove item
            </Action>
          </article>
        ))}
      </div>
      <table
        aria-label="Invoice item grid"
        className="hidden w-full min-w-[800px] text-left text-sm md:table"
      >
        <thead className="bg-muted">
          <tr>
            {[
              "Item / code / barcode",
              "Quantity",
              "Unit price",
              "Discount %",
              "Amount",
              "Action",
            ].map((h) => (
              <th key={h} className="p-3 text-xs">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {invoice.lines.map((l, index) => (
            <tr className="border-t border-border" key={l.id}>
              <td className="p-3">
                <ProductCell
                  item={items.find((p) => p.id === l.productId)}
                  fallback={l.productName ?? l.productId}
                />
              </td>
              {(["quantity", "price", "discount"] as const).map((key) => (
                <td key={key} className="w-28 p-2">
                  <input
                    className={control}
                    aria-label={`${key === "price" ? "Unit price" : key === "quantity" ? "Quantity" : "Discount"} ${index + 1}`}
                    type="number"
                    min={key === "quantity" ? 1 : 0}
                    max={key === "discount" ? 100 : undefined}
                    step={key === "quantity" ? 1 : 0.01}
                    value={Number.isNaN(l[key]) ? "" : l[key]}
                    onChange={(e) =>
                      onChange({
                        ...invoice,
                        lines: invoice.lines.map((row) =>
                          row.id === l.id
                            ? {
                                ...row,
                                [key]: e.target.value === "" ? NaN : Number(e.target.value),
                              }
                            : row,
                        ),
                      })
                    }
                  />
                </td>
              ))}
              <td className="whitespace-nowrap p-3 font-bold">{money(lineTotal(l))}</td>
              <td className="p-3">
                <Action
                  secondary
                  onClick={() =>
                    onChange({ ...invoice, lines: invoice.lines.filter((row) => row.id !== l.id) })
                  }
                >
                  Remove
                </Action>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!invoice.lines.length && (
        <p className="p-8 text-center text-sm text-muted-foreground">
          No items yet. Search by name, barcode or item code above and add to the grid.
        </p>
      )}
      <p className="border-t border-border px-3 py-2 text-xs text-muted-foreground">
        {invoice.lines.length} line(s) ·{" "}
        {invoice.lines.reduce((n, l) => n + (Number.isFinite(l.quantity) ? l.quantity : 0), 0)}{" "}
        total units
      </p>
    </div>
  );
}
export function ReceiptItemGrid({
  receipt,
  items,
  onChange,
}: {
  receipt: GoodsReceipt;
  items: Item[];
  onChange: (receipt: GoodsReceipt) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table aria-label="GRN item grid" className="w-full min-w-[700px] text-left text-sm">
        <thead className="bg-muted">
          <tr>
            {[
              "Item / code / barcode",
              "Quantity",
              "Unit cost",
              "Amount",
              ...(receipt.status === "Draft" ? ["Action"] : []),
            ].map((h) => (
              <th key={h} className="p-3 text-xs">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {receipt.lines.map((l, index) => (
            <tr className="border-t border-border" key={l.id}>
              <td className="p-3">
                <ProductCell
                  item={items.find((p) => p.id === l.productId)}
                  fallback={l.productId}
                  snapshot={receipt.status === "Posted" ? l : undefined}
                />
              </td>
              {(["quantity", "cost"] as const).map((key) => (
                <td key={key} className="w-32 p-2">
                  <input
                    className={control}
                    aria-label={`${key === "cost" ? "Unit cost" : "Quantity"} ${index + 1}`}
                    readOnly={receipt.status === "Posted"}
                    type="number"
                    min={key === "quantity" ? 1 : 0}
                    step={key === "quantity" ? 1 : 0.01}
                    value={Number.isNaN(l[key]) ? "" : l[key]}
                    onChange={(e) =>
                      onChange({
                        ...receipt,
                        lines: receipt.lines.map((row) =>
                          row.id === l.id
                            ? {
                                ...row,
                                [key]: e.target.value === "" ? NaN : Number(e.target.value),
                              }
                            : row,
                        ),
                      })
                    }
                  />
                </td>
              ))}
              <td className="whitespace-nowrap p-3 font-bold">{money(l.quantity * l.cost)}</td>
              {receipt.status === "Draft" && (
                <td className="p-3">
                  <Action
                    secondary
                    onClick={() =>
                      onChange({
                        ...receipt,
                        lines: receipt.lines.filter((row) => row.id !== l.id),
                      })
                    }
                  >
                    Remove
                  </Action>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {!receipt.lines.length && (
        <p className="p-8 text-center text-sm text-muted-foreground">
          No items yet. Search above and add received items to the grid.
        </p>
      )}
    </div>
  );
}
