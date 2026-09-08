import { useState } from "react";
import type { Invoice } from "@/lib/invoices";
import type { Customer } from "@/lib/customers";
import { readCatalog } from "@/lib/catalog";
import { dispatchDocuments } from "@/lib/shipping-documents";
import { DocumentActions } from "./DocumentActions";
export function InvoicePrintOptions({
  invoice,
  customer,
}: {
  invoice: Invoice;
  customer: Customer | undefined;
}) {
  const [kind, setKind] = useState<"invoice" | "delivery" | "stickers" | "bag">("invoice");
  const documents = dispatchDocuments(invoice, readCatalog(), customer);
  const data = documents[kind] ?? documents.invoice;
  return (
    <div className="w-full space-y-3 rounded-xl border border-border bg-card p-4">
      <h2 className="font-bold">Print documents</h2>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs font-bold">
          Document
          <select
            className="mt-2 block h-10 rounded-md border border-border bg-background px-3 text-sm"
            value={kind}
            onChange={(e) => setKind(e.target.value as typeof kind)}
          >
            <option value="invoice">Invoice</option>
            {invoice.status === "Confirmed" && (
              <>
                <option value="delivery">Delivery note</option>
                <option value="stickers">Packing stickers (100 × 150 mm)</option>
                {documents.bag && <option value="bag">Courier bag receipt</option>}
              </>
            )}
          </select>
        </label>
        <DocumentActions key={kind} data={data} />
      </div>
      {kind === "stickers" && (
        <p className="text-xs text-muted-foreground">
          One label per parcel. Choose 100 × 150 mm paper and actual size in your printer settings.
        </p>
      )}
    </div>
  );
}
