import { useState } from "react";
import { readInvoices } from "@/lib/invoices";
import { readCustomers } from "@/lib/customers";
import { readCatalog } from "@/lib/catalog";
import { dispatchDocuments } from "@/lib/shipping-documents";
import { DocumentActions } from "./DocumentActions";
import { Action, control } from "./CatalogUi";

export function DeliveryNotes({ onInvoices }: { onInvoices: () => void }) {
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState("");
  try {
    const customers = readCustomers();
    const catalog = readCatalog();
    const records = readInvoices()
      .filter((invoice) => invoice.status === "Confirmed")
      .sort((a, b) => b.date.localeCompare(a.date) || b.number.localeCompare(a.number))
      .map((invoice) => ({
        invoice,
        document: dispatchDocuments(
          invoice,
          catalog,
          customers.find((customer) => customer.id === invoice.customerId),
        ).delivery,
      }));
    const visible = records.filter(({ invoice, document }) =>
      [invoice.number, invoice.date, ...(document.party ?? [])]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
    );
    const selected = records.find(({ invoice }) => invoice.id === selectedId);
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold">Delivery Notes</h1>
            <p className="text-sm text-muted-foreground">
              Print delivery notes from confirmed invoices. Draft and void invoices are excluded.
            </p>
          </div>
          <Action onClick={onInvoices}>Go to invoices</Action>
        </div>
        <label className="block space-y-2 text-sm font-bold">
          Search delivery notes
          <input
            className={control}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Invoice number, recipient, address or date"
          />
        </label>
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted">
              <tr>
                {["Invoice", "Date", "Delivery to", "Units", "Actions"].map((heading) => (
                  <th key={heading} className="p-3">
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map(({ invoice, document }) => (
                <tr key={invoice.id} className="border-t border-border">
                  <td className="p-3 font-bold">{invoice.number}</td>
                  <td className="p-3">{invoice.date}</td>
                  <td className="p-3">
                    <strong>{document.party?.[0]}</strong>
                    <p className="whitespace-pre-line text-xs text-muted-foreground">
                      {document.party?.[1]}
                    </p>
                  </td>
                  <td className="p-3">
                    {invoice.lines.reduce((sum, line) => sum + line.quantity, 0)}
                  </td>
                  <td className="space-y-2 p-3">
                    <Action secondary onClick={() => setSelectedId(invoice.id)}>
                      View details
                    </Action>
                    <DocumentActions data={document} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!visible.length && (
            <p className="p-6 text-sm text-muted-foreground">
              {records.length
                ? "No delivery notes match your search."
                : "No delivery notes yet. Confirm an invoice to make its delivery note available here."}
            </p>
          )}
        </div>
        {selected && (
          <section
            className="space-y-4 rounded-xl border border-border bg-card p-5"
            aria-label="Delivery note details"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-bold">Delivery Note - {selected.invoice.number}</h2>
              <Action secondary onClick={() => setSelectedId("")}>
                Close details
              </Action>
            </div>
            <div>
              <p className="text-xs font-bold">DELIVERY TO</p>
              <strong>{selected.document.party?.[0]}</strong>
              <p className="whitespace-pre-line text-sm">
                {selected.document.party?.slice(1).join("\n")}
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    {selected.document.columns.map((column) => (
                      <th key={column} className="border-b p-2">
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {selected.document.rows.map((row, index) => (
                    <tr key={index}>
                      {row.map((cell, column) => (
                        <td key={column} className="whitespace-pre-line border-b p-2">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <DocumentActions key={selected.invoice.id} data={selected.document} />
          </section>
        )}
      </div>
    );
  } catch {
    return (
      <p role="alert" className="p-6 text-destructive">
        Delivery notes could not be loaded. Refresh the system to reconnect to the database.
      </p>
    );
  }
}
