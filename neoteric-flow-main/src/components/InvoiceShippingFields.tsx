import type { Invoice } from "@/lib/invoices";
import type { Customer } from "@/lib/customers";
export function InvoiceShippingFields({
  invoice,
  customer,
  onChange,
}: {
  invoice: Invoice;
  customer: Customer | undefined;
  onChange: (patch: Partial<Invoice>) => void;
}) {
  const shipping = invoice.shipping ?? {
    courier: "",
    barcode: "",
    recipient: customer?.name ?? "",
    phone: customer?.phone ?? "",
    address: customer?.address ?? "",
    parcels: 1,
  };
  const input = "mt-2 h-10 w-full rounded-md border border-border bg-background px-3 text-sm";
  return (
    <section className="space-y-4 rounded-xl border border-border p-4">
      <label className="block max-w-sm text-xs font-bold">
        Order type
        <select
          className={input}
          value={invoice.orderType ?? "Standard"}
          onChange={(e) =>
            onChange({
              orderType: e.target.value as "Standard" | "Online",
              ...(e.target.value === "Online" ? { shipping } : {}),
            })
          }
        >
          <option value="Standard">Standard sale</option>
          <option value="Online">Online order / courier delivery</option>
        </select>
      </label>
      {invoice.orderType === "Online" && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            {(
              [
                ["courier", "Courier company", 100],
                ["barcode", "Courier barcode / tracking number", 40],
                ["recipient", "Recipient name", 100],
                ["phone", "Recipient phone", 50],
              ] as const
            ).map(([key, label, max]) => (
              <label key={key} className="text-xs font-bold">
                {label}
                <input
                  className={input}
                  value={shipping[key]}
                  maxLength={max}
                  onChange={(e) => onChange({ shipping: { ...shipping, [key]: e.target.value } })}
                />
              </label>
            ))}
            <label className="text-xs font-bold sm:col-span-2">
              Delivery address (enter manually)
              <textarea
                className={`${input} h-24 py-2`}
                maxLength={500}
                value={shipping.address}
                onChange={(e) => onChange({ shipping: { ...shipping, address: e.target.value } })}
              />
            </label>
            <label className="text-xs font-bold">
              Number of parcels
              <input
                className={input}
                type="number"
                min={1}
                max={100}
                step={1}
                value={shipping.parcels}
                onChange={(e) =>
                  onChange({ shipping: { ...shipping, parcels: Number(e.target.value) } })
                }
              />
            </label>
          </div>
          <p className="text-xs text-muted-foreground">
            Enter the barcode supplied by your courier. These details are saved with this invoice
            and do not change the customer profile.
          </p>
        </>
      )}
    </section>
  );
}
