import { ItemBulkUpdate } from "./ItemBulkUpdate";
import { QuickItemDialog } from "./QuickItemDialog";
import { useAuth } from "@/hooks/use-auth";
import { ItemMovementReport } from "./ItemMovementReport";
import { saveItem } from "@/lib/database-client";
import { ReferenceEditor } from "./ReferenceEditor";
import { useCatalog } from "@/hooks/use-catalog";
import { exportRows } from "@/lib/csv";
import { useEffect, useState } from "react";
import {
  Boxes,
  ImagePlus,
  LayoutGrid,
  List,
  Package,
  Plus,
  Search,
  Settings2,
  Truck,
} from "lucide-react";
import { nextCode, type Catalog, type Item, type References } from "@/lib/catalog";
import { available, money } from "@/lib/invoices";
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

function ItemImage({ item, large = false }: { item: Item; large?: boolean }) {
  return (
    <div
      className={`relative grid place-items-center overflow-hidden rounded-lg bg-muted ${large ? "aspect-[4/3]" : "h-16 w-20 shrink-0"}`}
    >
      {item.image ? (
        <img src={item.image} alt={item.name} className="h-full w-full object-contain" />
      ) : (
        <div className="text-center text-muted-foreground">
          <Package className="mx-auto" size={large ? 54 : 25} />
          {large && <p className="mt-2 text-xs">No product image</p>}
        </div>
      )}
      {large && item.image.startsWith("/items/") && (
        <span className="absolute bottom-2 right-2 rounded bg-card/80 px-2 py-1 text-[9px] text-muted-foreground">
          Sample illustration
        </span>
      )}
    </div>
  );
}
function fresh(catalog: Catalog): Item {
  return {
    id: crypto.randomUUID(),
    code: nextCode(
      "ITM-",
      catalog.items.map((i) => i.code),
    ),
    name: "",
    sku: "",
    barcode: "",
    description: "",
    category: "",
    subcategory: "",
    brand: "",
    unit: "PCS",
    warehouse: "Main Warehouse",
    supplierId: "",
    cost: 0,
    price: 0,
    wholesale: 0,
    reseller: 0,
    stock: 0,
    reorder: 10,
    status: "Active",
    warranty: "",
    image: "",
  };
}
export function CatalogPage({
  create = false,
  stockView = false,
}: {
  create?: boolean;
  stockView?: boolean;
}) {
  const { catalog, setCatalog, invoices, error, setError, notice, setNotice, run } = useCatalog();
  const [item, setItem] = useState<Item | null>(null);
  const [quickItem, setQuickItem] = useState<Item | null>(null);
  const writable = useAuth().role !== "viewer";
  const [detail, setDetail] = useState<Item | null>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [supplierFilter, setSupplierFilter] = useState("");
  const [status, setStatus] = useState("");
  const [view, setView] = useState<"grid" | "list">(stockView ? "list" : "grid");
  const [referencesOpen, setReferencesOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [started, setStarted] = useState(false);
  useEffect(() => {
    if (create && catalog && !started) {
      setItem(fresh(catalog));
      setStarted(true);
    }
  }, [create, catalog, started]);
  if (!catalog)
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-extrabold">{stockView ? "Stock Overview" : "Items"}</h1>
        <Feedback error={error} notice={notice} />
        {catalog && !item && !detail && <ItemBulkUpdate catalog={catalog} onSaved={setCatalog} />}
        {!error && <p>Loading catalog…</p>}
      </div>
    );
  const quantity = (p: Item) => available(p.id, invoices, catalog.items);
  const stockLabel = (p: Item) =>
    p.status === "Inactive"
      ? "Inactive"
      : quantity(p) === 0
        ? "Out of stock"
        : quantity(p) <= p.reorder
          ? "Low stock"
          : "In stock";
  const visible = catalog.items.filter(
    (p) =>
      `${p.name} ${p.code} ${p.sku} ${p.barcode} ${p.brand}`
        .toLowerCase()
        .includes(query.toLowerCase()) &&
      (!category || p.category === category) &&
      (!supplierFilter || p.supplierId === supplierFilter) &&
      (!status || stockLabel(p) === status),
  );
  const update = (patch: Partial<Item>) => {
    if (item) setItem({ ...item, ...patch });
  };
  const editingExisting = !!item && catalog.items.some((p) => p.id === item.id);
  const upload = async (file: File | undefined) => {
    if (!file || !item) return;
    setError("");
    setUploading(true);
    try {
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 500 * 1024)
        throw new Error("Choose a JPG, PNG or WebP image up to 500 KB.");
      const image = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("Unable to read this image."));
        reader.readAsDataURL(file);
      });
      const preview = new Image();
      preview.src = image;
      await preview.decode();
      setItem((current) => (current?.id === item.id ? { ...current, image } : current));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load image.");
    } finally {
      setUploading(false);
    }
  };
  const close = () => {
    setItem(null);
    setDetail(null);
    setError("");
  };
  return (
    <div className="space-y-5 animate-enter">
      {quickItem && writable && (
        <QuickItemDialog
          key={quickItem.id}
          item={quickItem}
          onClose={() => setQuickItem(null)}
          onSaved={(data) => {
            setCatalog(data);
            setQuickItem(null);
            setNotice("Item updated.");
          }}
        />
      )}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-1 text-[10px] font-extrabold uppercase tracking-[.2em] text-muted-foreground">
            Inventory / Product catalog
          </div>
          <h1 className="text-2xl font-extrabold">
            {item
              ? editingExisting
                ? "Edit item"
                : "Register new item"
              : detail
                ? detail.name
                : stockView
                  ? "Stock Overview"
                  : "Items"}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Product images, specifications, supplier details and current stock.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(item || detail) && (
            <Action secondary onClick={close}>
              Back to items
            </Action>
          )}
          <Action secondary onClick={() => setReferencesOpen((v) => !v)}>
            <Settings2 size={14} />
            Dropdown values
          </Action>
          {!item && (
            <Action
              onClick={() => {
                setItem(fresh(catalog));
                setDetail(null);
                setError("");
                setNotice("");
              }}
            >
              <Plus size={15} />
              Add Item
            </Action>
          )}
        </div>
      </header>
      <Feedback error={error} notice={notice} />
      {catalog && !item && !detail && <ItemBulkUpdate catalog={catalog} onSaved={setCatalog} />}
      {referencesOpen && (
        <ReferenceEditor
          catalog={catalog}
          onSave={(data) => {
            if (item) {
              const categoryIndex = catalog.references.categories.indexOf(item.category);
              const subIndex = catalog.references.subcategories.findIndex(
                (s) => s.category === item.category && s.name === item.subcategory,
              );
              setItem({
                ...item,
                category: data.references.categories[categoryIndex] ?? item.category,
                subcategory: data.references.subcategories[subIndex]?.name ?? item.subcategory,
              });
            }
            if (detail) setDetail(data.items.find((p) => p.id === detail.id) ?? detail);
            setCatalog(data);
            setNotice("Dropdown value added.");
          }}
        />
      )}
      {item ? (
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              const data = await saveItem(item);
              setCatalog(data);
              setDetail(data.items.find((p) => p.id === item.id) ?? null);
              setItem(null);
              setNotice(
                "Item saved. It is now available in the catalog and invoice product dropdown.",
              );
            });
          }}
        >
          <div className="grid items-start gap-5 xl:grid-cols-[300px_1fr]">
            <Panel title="Product image">
              <ItemImage item={item} large />
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-primary/40 p-4 text-xs font-bold text-primary">
                <ImagePlus size={17} />
                {uploading ? "Loading image…" : "Upload product image"}
                <input
                  aria-label="Upload product image"
                  type="file"
                  className="sr-only"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={uploading}
                  onChange={(e) => {
                    void upload(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
              <p className="text-xs leading-5 text-muted-foreground">
                JPG, PNG or WebP, up to 500 KB. Your image is saved with this item.
              </p>
              {item.image && (
                <Action secondary onClick={() => update({ image: "" })}>
                  Remove image
                </Action>
              )}
            </Panel>
            <div className="space-y-5">
              <Panel title="Item identity">
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField
                    label="Item code"
                    value={item.code}
                    onChange={(e) => update({ code: e.target.value })}
                    required
                  />
                  <TextField
                    label="Item name"
                    value={item.name}
                    onChange={(e) => update({ name: e.target.value })}
                    required
                  />
                  <TextField
                    label="SKU"
                    value={item.sku}
                    onChange={(e) => update({ sku: e.target.value })}
                    required
                  />
                  <TextField
                    label="Barcode"
                    value={item.barcode}
                    onChange={(e) => update({ barcode: e.target.value })}
                  />
                </div>
                <NotesField
                  label="Description / specifications"
                  value={item.description}
                  onChange={(description) => update({ description })}
                />
              </Panel>
              <Panel title="Classification & supplier">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <SelectField
                    label="Category"
                    value={item.category}
                    onChange={(category) => update({ category, subcategory: "" })}
                    options={catalog.references.categories}
                    required
                  />
                  <SelectField
                    label="Subcategory"
                    value={item.subcategory}
                    onChange={(subcategory) => update({ subcategory })}
                    options={catalog.references.subcategories
                      .filter((s) => s.category === item.category)
                      .map((s) => s.name)}
                    disabled={!item.category}
                  />
                  <SelectField
                    label="Brand"
                    value={item.brand}
                    onChange={(brand) => update({ brand })}
                    options={catalog.references.brands}
                    required
                  />
                  <SelectField
                    label="Unit of measure"
                    value={item.unit}
                    onChange={(unit) => update({ unit })}
                    options={catalog.references.units}
                    required
                  />
                  <SelectField
                    label="Supplier"
                    value={item.supplierId}
                    onChange={(supplierId) => update({ supplierId })}
                    options={catalog.suppliers
                      .filter((s) => s.status === "Active" || s.id === item.supplierId)
                      .map((s) => ({
                        value: s.id,
                        label: `${s.name}${s.status === "Inactive" ? " (Inactive)" : ""}`,
                      }))}
                    required
                  />
                  <SelectField
                    label="Warehouse"
                    value={item.warehouse}
                    onChange={(warehouse) => update({ warehouse })}
                    options={catalog.references.warehouses}
                    disabled={editingExisting}
                    required
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  Register suppliers under Purchasing → Suppliers. Add categories, brands and units
                  using Dropdown values above.
                </p>
              </Panel>
              <Panel title="Pricing & inventory">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {(
                    [
                      ["cost", "Cost price (LKR)"],
                      ["price", "Retail price (LKR)"],
                      ["wholesale", "Wholesale price (LKR)"],
                      ["reseller", "Reseller price (LKR)"],
                      ["stock", editingExisting ? "Stock before sales" : "Opening stock"],
                      ["reorder", "Reorder level"],
                    ] as const
                  ).map(([key, label]) => (
                    <TextField
                      key={key}
                      label={label}
                      type="number"
                      min={0}
                      step={key === "stock" || key === "reorder" ? 1 : 0.01}
                      value={item[key]}
                      readOnly={key === "stock" && editingExisting}
                      onChange={(e) =>
                        update({ [key]: e.target.value === "" ? NaN : Number(e.target.value) })
                      }
                      required
                    />
                  ))}
                  <SelectField
                    label="Status"
                    value={item.status}
                    onChange={(status) => update({ status: status as Item["status"] })}
                    options={["Active", "Inactive"]}
                    required
                  />
                  <TextField
                    label="Warranty / service terms"
                    value={item.warranty}
                    onChange={(e) => update({ warranty: e.target.value })}
                  />
                </div>
                {editingExisting && (
                  <p className="text-xs text-muted-foreground">
                    Available now:{" "}
                    <strong>
                      {quantity(item)} {item.unit}
                    </strong>
                    . Receive additional stock through a GRN. Existing warehouse and stock totals
                    are protected.
                  </p>
                )}
              </Panel>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Action secondary onClick={close}>
              Cancel
            </Action>
            <Action type="submit" disabled={uploading}>
              {uploading ? "Loading image…" : "Save Item"}
            </Action>
          </div>
        </form>
      ) : detail ? (
        <div className="grid gap-5 lg:grid-cols-[350px_1fr]">
          <Panel>
            <ItemImage item={detail} large />
            <Status warning={stockLabel(detail) !== "In stock"}>{stockLabel(detail)}</Status>
            <Action
              onClick={() => {
                setItem(detail);
                setDetail(null);
              }}
            >
              Edit item
            </Action>
          </Panel>
          <div className="space-y-5">
            <ItemMovementReport
              key={detail.id}
              catalog={catalog}
              invoices={invoices}
              itemId={detail.id}
            />
            <Panel title="Product details">
              <p className="whitespace-pre-wrap text-sm text-muted-foreground">
                {detail.description || "No description added."}
              </p>
              <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {[
                  ["Item code", detail.code],
                  ["SKU", detail.sku],
                  ["Barcode", detail.barcode || "—"],
                  ["Category", detail.category],
                  ["Subcategory", detail.subcategory || "—"],
                  ["Brand", detail.brand],
                  ["Unit", detail.unit],
                  ["Warehouse", detail.warehouse],
                  ["Warranty", detail.warranty || "—"],
                  ["Retail price", money(detail.price)],
                  ["Wholesale price", money(detail.wholesale)],
                  ["Reseller price", money(detail.reseller)],
                  ["Cost price", money(detail.cost)],
                  ["Available stock", `${quantity(detail)} ${detail.unit}`],
                  ["Reorder level", detail.reorder],
                  ["Status", detail.status],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd className="mt-1 break-words text-sm font-bold">{value}</dd>
                  </div>
                ))}
              </dl>
            </Panel>
            <Panel title="Preferred supplier">
              {(() => {
                const s = catalog.suppliers.find((s) => s.id === detail.supplierId);
                return s ? (
                  <div className="space-y-2 text-sm">
                    <h3 className="flex items-center gap-2 font-bold">
                      <Truck size={17} />
                      {s.name}
                    </h3>
                    <p>
                      {s.contact} · {s.phone}
                    </p>
                    <p>
                      {s.address}, {s.city}, {s.country}
                    </p>
                    <p className="text-muted-foreground">
                      {s.paymentTerms} · {s.currency} · {s.status}
                    </p>
                  </div>
                ) : (
                  <p>No supplier linked.</p>
                );
              })()}
            </Panel>
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ["Catalog items", catalog.items.length, Boxes],
              ["Active items", catalog.items.filter((p) => p.status === "Active").length, Package],
              [
                "Low / out of stock",
                catalog.items.filter((p) => p.status === "Active" && quantity(p) <= p.reorder)
                  .length,
                Truck,
              ],
              [
                "Stock value",
                money(catalog.items.reduce((sum, p) => sum + quantity(p) * p.cost, 0)),
                LayoutGrid,
              ],
            ].map(([label, value, Icon]) => {
              const Symbol = Icon as typeof Boxes;
              return (
                <Panel key={String(label)}>
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-muted-foreground">{String(label)}</p>
                    <Symbol size={17} className="text-primary" />
                  </div>
                  <p className="text-xl font-extrabold">{String(value)}</p>
                </Panel>
              );
            })}
          </div>
          <Panel>
            <div className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr_1fr]">
              <label className="relative">
                <span className="sr-only">Search items</span>
                <Search className="absolute left-3 top-3 text-muted-foreground" size={16} />
                <input
                  className={`${control} pl-9`}
                  placeholder="Search name, code, SKU or barcode…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
              <SelectField
                label="Category filter"
                value={category}
                onChange={setCategory}
                options={catalog.references.categories}
                placeholder="All categories"
              />
              <SelectField
                label="Supplier filter"
                value={supplierFilter}
                onChange={setSupplierFilter}
                options={catalog.suppliers.map((s) => ({ value: s.id, label: s.name }))}
                placeholder="All suppliers"
              />
              <SelectField
                label="Stock / status"
                value={status}
                onChange={setStatus}
                options={["In stock", "Low stock", "Out of stock", "Inactive"]}
                placeholder="All statuses"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">
                {visible.length} of {catalog.items.length} items
              </p>
              <div className="flex gap-2">
                <Action
                  secondary
                  onClick={() => {
                    setQuery("");
                    setCategory("");
                    setSupplierFilter("");
                    setStatus("");
                  }}
                >
                  Clear filters
                </Action>
                <Action
                  secondary
                  onClick={() =>
                    exportRows("items.csv", [
                      [
                        "Code",
                        "Name",
                        "SKU",
                        "Barcode",
                        "Category",
                        "Brand",
                        "Supplier",
                        "Unit",
                        "Warehouse",
                        "Cost",
                        "Retail",
                        "Wholesale",
                        "Reseller",
                        "Available",
                        "Reorder",
                        "Status",
                      ],
                      ...visible.map((p) => [
                        p.code,
                        p.name,
                        p.sku,
                        p.barcode,
                        p.category,
                        p.brand,
                        catalog.suppliers.find((s) => s.id === p.supplierId)?.name ?? "",
                        p.unit,
                        p.warehouse,
                        p.cost,
                        p.price,
                        p.wholesale,
                        p.reseller,
                        quantity(p),
                        p.reorder,
                        p.status,
                      ]),
                    ])
                  }
                >
                  Export CSV
                </Action>
                <button
                  aria-label="Grid view"
                  aria-pressed={view === "grid"}
                  onClick={() => setView("grid")}
                  className={`rounded-lg border p-2 ${view === "grid" ? "bg-primary text-primary-foreground" : "border-border"}`}
                >
                  <LayoutGrid size={17} />
                </button>
                <button
                  aria-label="List view"
                  aria-pressed={view === "list"}
                  onClick={() => setView("list")}
                  className={`rounded-lg border p-2 ${view === "list" ? "bg-primary text-primary-foreground" : "border-border"}`}
                >
                  <List size={17} />
                </button>
              </div>
            </div>
          </Panel>
          {visible.length === 0 ? (
            <Panel>
              <p className="py-10 text-center text-sm text-muted-foreground">
                No items match these filters. Clear filters or add a new item.
              </p>
            </Panel>
          ) : view === "grid" ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {visible.map((p) => (
                <article
                  key={p.id}
                  className="overflow-hidden rounded-xl border border-border bg-card shadow-soft"
                >
                  <div className="p-3">
                    <ItemImage item={p} large />
                  </div>
                  <div className="space-y-3 px-4 pb-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        {p.code} · {p.brand}
                      </p>
                      <Status warning={stockLabel(p) !== "In stock"}>{stockLabel(p)}</Status>
                    </div>
                    <h2 className="text-sm font-extrabold">{p.name}</h2>
                    <p className="line-clamp-2 min-h-9 text-xs leading-5 text-muted-foreground">
                      {p.description || "Add a product description."}
                    </p>
                    <div className="flex items-end justify-between border-t border-border pt-3">
                      <div>
                        <p className="text-[10px] text-muted-foreground">Retail price</p>
                        <p className="text-base font-extrabold">{money(p.price)}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-[10px] text-muted-foreground">Available</p>
                        <p className="text-sm font-bold">
                          {quantity(p)} {p.unit}
                        </p>
                      </div>
                    </div>
                    <p className="truncate text-xs text-muted-foreground">
                      {catalog.suppliers.find((s) => s.id === p.supplierId)?.name}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {writable && (
                        <Action secondary onClick={() => setQuickItem(p)}>
                          Quick edit
                        </Action>
                      )}
                      <Action secondary onClick={() => setDetail(p)}>
                        View details
                      </Action>
                      <Action
                        onClick={() => {
                          setItem(p);
                          setNotice("");
                        }}
                      >
                        Edit
                      </Action>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <Panel>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[950px] text-left text-xs">
                  <thead>
                    <tr>
                      {[
                        "Product",
                        "Category / brand",
                        "Supplier",
                        "Cost / retail",
                        "Warehouse",
                        "Stock",
                        "Status",
                        "Actions",
                      ].map((h) => (
                        <th key={h} className="pb-3 pr-4 text-muted-foreground">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((p) => (
                      <tr className="border-t border-border" key={p.id}>
                        <td className="py-3 pr-4">
                          <div className="flex items-center gap-3">
                            <ItemImage item={p} />
                            <div className="space-y-1">
                              <p className="font-bold">{p.name}</p>
                              <p className="text-muted-foreground">
                                {p.code} · {p.sku}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="pr-4">
                          {p.category}
                          <br />
                          {p.brand}
                        </td>
                        <td className="pr-4">
                          {catalog.suppliers.find((s) => s.id === p.supplierId)?.name}
                        </td>
                        <td className="pr-4">
                          {money(p.cost)}
                          <br />
                          <strong>{money(p.price)}</strong>
                        </td>
                        <td className="pr-4">{p.warehouse}</td>
                        <td className="pr-4">
                          {quantity(p)} {p.unit}
                          <br />
                          <span className="text-muted-foreground">Reorder: {p.reorder}</span>
                        </td>
                        <td className="pr-4">
                          <Status warning={stockLabel(p) !== "In stock"}>{stockLabel(p)}</Status>
                        </td>
                        <td>
                          {writable && (
                            <Action secondary onClick={() => setQuickItem(p)}>
                              Quick edit
                            </Action>
                          )}
                          <Action secondary onClick={() => setDetail(p)}>
                            View / edit
                          </Action>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
