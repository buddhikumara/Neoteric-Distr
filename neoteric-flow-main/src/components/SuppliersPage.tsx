import { saveSupplier } from "@/lib/database-client";
import { useCatalog } from "@/hooks/use-catalog";
import { exportRows } from "@/lib/csv";
import { useState } from "react";
import { Building2, Plus, Search, Settings2 } from "lucide-react";
import { nextCode, type Catalog, type Supplier } from "@/lib/catalog";
import {
  Action,
  Feedback,
  NotesField,
  Panel,
  SelectField,
  Status,
  TextField,
  control,
} from "./CatalogUi";
import { ReferenceEditor } from "./ReferenceEditor";

function fresh(catalog: Catalog): Supplier {
  return {
    id: crypto.randomUUID(),
    code: nextCode(
      "SUP-",
      catalog.suppliers.map((s) => s.code),
    ),
    name: "",
    contact: "",
    phone: "",
    email: "",
    address: "",
    city: "",
    country: "Sri Lanka",
    registration: "",
    taxNumber: "",
    currency: "LKR",
    paymentTerms: "30 days",
    creditLimit: 0,
    status: "Active",
    notes: "",
  };
}
export function SuppliersPage() {
  const { catalog, setCatalog, error, notice, setNotice, run } = useCatalog();
  const [supplier, setSupplier] = useState<Supplier | null>(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [referencesOpen, setReferencesOpen] = useState(false);
  if (!catalog)
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-extrabold">Suppliers</h1>
        <Feedback error={error} notice={notice} />
        {!error && <p>Loading suppliers…</p>}
      </div>
    );
  const update = (patch: Partial<Supplier>) => {
    if (supplier) setSupplier({ ...supplier, ...patch });
  };
  const visible = catalog.suppliers.filter(
    (s) =>
      `${s.name} ${s.code} ${s.contact} ${s.phone} ${s.email}`
        .toLowerCase()
        .includes(query.toLowerCase()) &&
      (!status || s.status === status),
  );
  const existing = supplier && catalog.suppliers.some((s) => s.id === supplier.id);
  return (
    <div className="space-y-5 animate-enter">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="mb-1 text-[10px] font-extrabold uppercase tracking-[.2em] text-muted-foreground">
            Purchasing / Supplier directory
          </p>
          <h1 className="text-2xl font-extrabold">
            {supplier ? (existing ? "Edit supplier" : "Supplier registration") : "Suppliers"}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage supplier contacts, registration details and purchasing terms.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Action secondary onClick={() => setReferencesOpen((v) => !v)}>
            <Settings2 size={14} />
            Dropdown values
          </Action>
          {supplier ? (
            <Action secondary onClick={() => setSupplier(null)}>
              Back to suppliers
            </Action>
          ) : (
            <Action
              onClick={() => {
                setSupplier(fresh(catalog));
                setNotice("");
              }}
            >
              <Plus size={15} />
              Register Supplier
            </Action>
          )}
        </div>
      </header>
      <Feedback error={error} notice={notice} />
      {referencesOpen && (
        <ReferenceEditor
          catalog={catalog}
          onSave={(data) => {
            setCatalog(data);
            setNotice("Dropdown value added.");
          }}
        />
      )}
      {supplier ? (
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              setCatalog(await saveSupplier(supplier));
              setSupplier(null);
              setNotice(
                "Supplier saved. Active suppliers are available in item registration and GRN dropdowns.",
              );
            });
          }}
        >
          <div className="grid items-start gap-5 xl:grid-cols-[1.3fr_1fr]">
            <div className="space-y-5">
              <Panel title="Business information">
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField
                    label="Supplier code"
                    value={supplier.code}
                    onChange={(e) => update({ code: e.target.value })}
                    required
                  />
                  <TextField
                    label="Company / business name"
                    value={supplier.name}
                    onChange={(e) => update({ name: e.target.value })}
                    required
                  />
                  <TextField
                    label="Business registration number"
                    value={supplier.registration}
                    onChange={(e) => update({ registration: e.target.value })}
                  />
                  <TextField
                    label="Tax / VAT number"
                    value={supplier.taxNumber}
                    onChange={(e) => update({ taxNumber: e.target.value })}
                  />
                  <SelectField
                    label="Supplier status"
                    value={supplier.status}
                    onChange={(status) => update({ status: status as Supplier["status"] })}
                    options={["Active", "Inactive"]}
                    required
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  Inactive suppliers remain in existing records but cannot be selected for new
                  purchases.
                </p>
              </Panel>
              <Panel title="Contact & address">
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField
                    label="Contact person"
                    value={supplier.contact}
                    onChange={(e) => update({ contact: e.target.value })}
                    required
                  />
                  <TextField
                    label="Phone number"
                    type="tel"
                    value={supplier.phone}
                    onChange={(e) => update({ phone: e.target.value })}
                    required
                  />
                  <TextField
                    label="Email address"
                    type="email"
                    value={supplier.email}
                    onChange={(e) => update({ email: e.target.value })}
                  />
                  <TextField
                    label="Street address"
                    value={supplier.address}
                    onChange={(e) => update({ address: e.target.value })}
                    required
                  />
                  <TextField
                    label="City"
                    value={supplier.city}
                    onChange={(e) => update({ city: e.target.value })}
                    required
                  />
                  <SelectField
                    label="Country"
                    value={supplier.country}
                    onChange={(country) => update({ country })}
                    options={catalog.references.countries}
                    required
                  />
                </div>
              </Panel>
            </div>
            <div className="space-y-5">
              <Panel title="Purchasing terms">
                <div className="grid gap-4 sm:grid-cols-2">
                  <SelectField
                    label="Currency"
                    value={supplier.currency}
                    onChange={(currency) => update({ currency })}
                    options={catalog.references.currencies}
                    required
                  />
                  <SelectField
                    label="Payment terms"
                    value={supplier.paymentTerms}
                    onChange={(paymentTerms) => update({ paymentTerms })}
                    options={catalog.references.paymentTerms}
                    required
                  />
                  <TextField
                    label={`Agreed credit limit (${supplier.currency || "currency"})`}
                    type="number"
                    min={0}
                    step="0.01"
                    value={supplier.creditLimit}
                    onChange={(e) =>
                      update({ creditLimit: e.target.value === "" ? NaN : Number(e.target.value) })
                    }
                    required
                  />
                </div>
                <NotesField
                  label="Notes"
                  value={supplier.notes}
                  onChange={(notes) => update({ notes })}
                />
              </Panel>
              {existing && (
                <Panel title="Linked products">
                  <div className="space-y-2">
                    {catalog.items
                      .filter((p) => p.supplierId === supplier.id)
                      .map((p) => (
                        <div
                          key={p.id}
                          className="flex justify-between gap-3 rounded-lg bg-muted p-3 text-xs"
                        >
                          <strong>{p.name}</strong>
                          <span>{p.code}</span>
                        </div>
                      ))}
                    {!catalog.items.some((p) => p.supplierId === supplier.id) && (
                      <p className="text-sm text-muted-foreground">
                        No items linked yet. Select this supplier in an item form.
                      </p>
                    )}
                  </div>
                </Panel>
              )}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Action secondary onClick={() => setSupplier(null)}>
              Cancel
            </Action>
            <Action type="submit">Save Supplier</Action>
          </div>
        </form>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              ["Registered suppliers", catalog.suppliers.length],
              ["Active suppliers", catalog.suppliers.filter((s) => s.status === "Active").length],
              ["Countries", new Set(catalog.suppliers.map((s) => s.country)).size],
            ].map(([label, value]) => (
              <Panel key={label}>
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="text-2xl font-extrabold">{value}</p>
              </Panel>
            ))}
          </div>
          <Panel>
            <div className="flex flex-wrap items-end gap-3">
              <label className="relative min-w-52 flex-1">
                <span className="sr-only">Search suppliers</span>
                <Search size={16} className="absolute left-3 top-3 text-muted-foreground" />
                <input
                  className={`${control} pl-9`}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search supplier, code, contact or phone…"
                />
              </label>
              <SelectField
                label="Status filter"
                value={status}
                onChange={setStatus}
                options={["Active", "Inactive"]}
                placeholder="All suppliers"
              />
              <Action
                secondary
                onClick={() =>
                  exportRows("suppliers.csv", [
                    [
                      "Code",
                      "Name",
                      "Contact",
                      "Phone",
                      "Email",
                      "Address",
                      "City",
                      "Country",
                      "Registration",
                      "Tax number",
                      "Currency",
                      "Payment terms",
                      "Credit limit",
                      "Status",
                    ],
                    ...visible.map((s) => [
                      s.code,
                      s.name,
                      s.contact,
                      s.phone,
                      s.email,
                      s.address,
                      s.city,
                      s.country,
                      s.registration,
                      s.taxNumber,
                      s.currency,
                      s.paymentTerms,
                      s.creditLimit,
                      s.status,
                    ]),
                  ])
                }
              >
                Export CSV
              </Action>
            </div>
          </Panel>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {visible.map((s) => (
              <Panel key={s.id}>
                <div className="flex items-start justify-between">
                  <div className="grid size-10 place-items-center rounded-lg bg-info-soft text-primary">
                    <Building2 size={21} />
                  </div>
                  <Status warning={s.status !== "Active"}>{s.status}</Status>
                </div>
                <div>
                  <p className="text-[10px] font-bold tracking-wider text-muted-foreground">
                    {s.code}
                  </p>
                  <h2 className="mt-1 text-base font-extrabold">{s.name}</h2>
                </div>
                <div className="space-y-1 text-xs text-muted-foreground">
                  <p>
                    {s.contact} · {s.phone}
                  </p>
                  <p>{s.email || "No email added"}</p>
                  <p>
                    {s.city}, {s.country}
                  </p>
                </div>
                <div className="flex justify-between border-t border-border pt-3 text-xs">
                  <span>
                    {s.paymentTerms} · {s.currency}
                  </span>
                  <strong>{catalog.items.filter((p) => p.supplierId === s.id).length} items</strong>
                </div>
                <Action
                  secondary
                  onClick={() => {
                    setSupplier(s);
                    setNotice("");
                  }}
                >
                  View / edit supplier
                </Action>
              </Panel>
            ))}
          </div>
          {visible.length === 0 && (
            <Panel>
              <p className="py-8 text-center text-sm text-muted-foreground">
                No suppliers found. Register a supplier or change your search.
              </p>
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
