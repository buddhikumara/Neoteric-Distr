import { recordStore } from "./storage.ts";
import { z } from "zod";
import { activeCompanyId, scopedKey } from "./company.ts";
import { available, readInvoices } from "./invoices.ts";

const text = z.string().trim().max(200);
const required = text.min(1, "This field is required");
const cash = z
  .number()
  .finite()
  .min(0)
  .max(1e10)
  .refine(
    (n) => Math.abs(n * 100 - Math.round(n * 100)) < 0.0001,
    "Use at most two decimal places",
  );
export const supplierSchema = z.object({
  id: required,
  code: required,
  name: required,
  contact: required,
  phone: required,
  email: z.union([z.literal(""), z.string().trim().email()]),
  address: required,
  city: required,
  country: required,
  registration: text,
  taxNumber: text,
  currency: required,
  paymentTerms: required,
  creditLimit: cash,
  status: z.enum(["Active", "Inactive"]),
  notes: z.string().max(2000),
});
export const itemSchema = z.object({
  id: required,
  code: required,
  name: required,
  sku: required,
  barcode: text,
  description: z.string().trim().max(2000),
  category: required,
  subcategory: text,
  brand: required,
  unit: required,
  warehouse: required,
  supplierId: required,
  cost: cash,
  price: cash,
  wholesale: cash,
  reseller: cash.default(0),
  stock: z.number().finite().int().min(0).max(1e7),
  reorder: z.number().finite().int().min(0).max(1e7),
  status: z.enum(["Active", "Inactive"]),
  warranty: text,
  image: z
    .string()
    .max(700000)
    .refine(
      (v) =>
        !v ||
        /^\/items\/[a-z0-9-]+\.svg$/.test(v) ||
        /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v),
      "Upload a JPG, PNG or WebP image",
    ),
});
export type Item = z.infer<typeof itemSchema>;
export type Supplier = z.infer<typeof supplierSchema>;
export const referenceSchema = z.object({
  categories: z.array(required),
  subcategories: z.array(z.object({ name: required, category: required })),
  brands: z.array(required),
  units: z.array(required),
  warehouses: z.array(required),
  countries: z.array(required),
  currencies: z.array(required),
  paymentTerms: z.array(required),
});
export type References = z.infer<typeof referenceSchema>;
export type ReferenceKey = Exclude<keyof References, "subcategories">;
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v);
export const supplierPaymentSchema = z.object({
  id: required,
  date: isoDate,
  amount: cash.refine((value) => value > 0),
  method: z.enum(["Cash", "Card", "Bank Transfer", "Cheque", "Online Payment", "Other"]),
  reference: text,
});
export const grnReturnInputSchema = z.object({
  id: required,
  date: isoDate,
  reason: z.string().trim().min(1, "Enter a return reason").max(2000),
  lines: z
    .array(
      z.object({
        lineId: required,
        quantity: z.number().finite().int().positive().max(1e6),
      }),
    )
    .min(1, "Select at least one item to return"),
});
export const grnReturnSchema = grnReturnInputSchema.extend({ number: required });
export type GrnReturn = z.infer<typeof grnReturnSchema>;
export const receiptSchema = z.object({
  returns: z.array(grnReturnSchema).optional(),
  payments: z.array(supplierPaymentSchema).optional(),
  id: required,
  number: required,
  date: isoDate,
  supplierId: required,
  supplierInvoice: required,
  warehouse: required,
  status: z.enum(["Draft", "Posted"]),
  notes: z.string().max(2000),
  lines: z
    .array(
      z.object({
        id: required,
        productId: required,
        productName: z.string().optional(),
        productCode: z.string().optional(),
        productBarcode: z.string().optional(),
        quantity: z.number().finite().int().positive().max(1e6),
        cost: cash,
      }),
    )
    .min(1, "Add at least one item"),
});
export type GoodsReceipt = z.infer<typeof receiptSchema>;
export const catalogSchema = z.object({
  version: z.literal(1),
  items: z.array(itemSchema),
  suppliers: z.array(supplierSchema),
  references: referenceSchema,
  receipts: z.array(receiptSchema),
});
export type Catalog = z.infer<typeof catalogSchema>;
export const catalogKey = "neoteric-catalog-v1";
const defaultSupplier = {
  contact: "Sales Team",
  phone: "+94 11 000 0000",
  email: "",
  address: "Colombo",
  city: "Colombo",
  country: "Sri Lanka",
  registration: "",
  taxNumber: "",
  currency: "LKR",
  paymentTerms: "30 days",
  creditLimit: 0,
  status: "Active" as const,
  notes: "Sample supplier — replace with your supplier's details.",
};
export const seedSuppliers: Supplier[] = [
  { ...defaultSupplier, id: "SUP-001", code: "SUP-001", name: "Global Trading Lanka" },
  { ...defaultSupplier, id: "SUP-002", code: "SUP-002", name: "Asia Electronics" },
  {
    ...defaultSupplier,
    id: "SUP-003",
    code: "SUP-003",
    name: "Shenzhen Mobile Accessories Ltd",
    country: "China",
    city: "Shenzhen",
    address: "Shenzhen",
    phone: "+86 755 0000 0000",
    currency: "USD",
  },
];
export const seedItems: Item[] = [
  [
    "1001",
    "USB-C 20W Charger",
    "Chargers",
    "Wall Chargers",
    "Anker",
    1850,
    2650,
    248,
    "charger",
    "Compact USB-C wall adapter for daily charging.",
  ],
  [
    "1002",
    "Lightning Cable",
    "Cables",
    "Charging Cables",
    "Baseus",
    780,
    1250,
    42,
    "cable",
    "Lightning charging cable for compatible devices.",
  ],
  [
    "1003",
    "Bluetooth Speaker",
    "Audio",
    "Speakers",
    "JBL",
    4200,
    5990,
    86,
    "speaker",
    "Portable wireless speaker for home and travel.",
  ],
  [
    "1004",
    "Power Bank 10000mAh",
    "Power",
    "Power Banks",
    "Xiaomi",
    3450,
    4850,
    0,
    "power-bank",
    "Compact backup battery with a 10,000 mAh capacity.",
  ],
  [
    "1005",
    "Wireless Earbuds",
    "Audio",
    "Earbuds",
    "SoundPEATS",
    5100,
    7450,
    119,
    "earbuds",
    "Wireless earbuds with a portable charging case.",
  ],
  [
    "1006",
    "Phone Holder",
    "Accessories",
    "Stands",
    "Baseus",
    1100,
    1750,
    64,
    "holder",
    "Desktop phone holder for a comfortable viewing angle.",
  ],
].map(([id, name, category, subcategory, brand, cost, price, stock, art, description]) => ({
  id: `ITM-${id}`,
  code: `ITM-${id}`,
  name: String(name),
  category: String(category),
  subcategory: String(subcategory),
  brand: String(brand),
  cost: Number(cost),
  price: Number(price),
  stock: Number(stock),
  wholesale: Number(price),
  reseller: 0,
  description: String(description),
  sku: `SKU-${id}`,
  barcode: "",
  unit: "PCS",
  warehouse: "Main Warehouse",
  supplierId: "SUP-001",
  reorder: 50,
  status: "Active",
  warranty: "",
  image: `/items/${art}.svg`,
}));
export function defaultCatalog(): Catalog {
  return structuredClone({
    version: 1,
    items: seedItems,
    suppliers: seedSuppliers,
    receipts: [],
    references: {
      categories: ["Chargers", "Cables", "Audio", "Power", "Accessories"],
      subcategories: [
        { name: "Wall Chargers", category: "Chargers" },
        { name: "Charging Cables", category: "Cables" },
        { name: "Speakers", category: "Audio" },
        { name: "Earbuds", category: "Audio" },
        { name: "Power Banks", category: "Power" },
        { name: "Stands", category: "Accessories" },
      ],
      brands: ["Anker", "Baseus", "JBL", "Xiaomi", "SoundPEATS"],
      units: ["PCS", "BOX", "PACK", "SET"],
      warehouses: ["Main Warehouse", "Dispatch Warehouse"],
      countries: ["Sri Lanka", "China", "India", "United Arab Emirates"],
      currencies: ["LKR", "USD", "INR", "AED"],
      paymentTerms: ["Cash on delivery", "7 days", "14 days", "30 days", "60 days"],
    },
  });
}
export function readCatalog(): Catalog {
  const raw = recordStore.getItem(scopedKey(catalogKey));
  if (raw !== null) return catalogSchema.parse(JSON.parse(raw));
  const catalog = defaultCatalog();
  if (activeCompanyId() !== "default") {
    catalog.items = [];
    catalog.suppliers = [];
  }
  return catalog;
}
function writeCatalog(catalog: Catalog) {
  catalogSchema.parse(catalog);
  try {
    recordStore.setItem(scopedKey(catalogKey), JSON.stringify(catalog));
  } catch {
    throw new Error(
      "Could not save. Browser storage may be full or unavailable. Try a smaller image; your previous records are unchanged.",
    );
  }
  return catalog;
}
function parsed<T>(schema: z.ZodType<T, z.ZodTypeDef, unknown>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success)
    throw new Error(result.error.issues.map((i) => `${i.path.join(" ")}: ${i.message}`).join(". "));
  return result.data;
}
function unique<T extends { id: string }>(all: T[], record: T, keys: (keyof T)[]) {
  for (const key of keys) {
    const value = String(record[key]).trim().toLowerCase();
    if (
      value &&
      all.some(
        (other) => other.id !== record.id && String(other[key]).trim().toLowerCase() === value,
      )
    )
      throw new Error(`Another record already uses this ${String(key)}.`);
  }
}
export function saveSupplier(input: Supplier) {
  const supplier = parsed(supplierSchema, input);
  const catalog = readCatalog();
  unique(catalog.suppliers, supplier, ["code", "name", "registration"]);
  for (const [field, values] of [
    ["country", catalog.references.countries],
    ["currency", catalog.references.currencies],
    ["paymentTerms", catalog.references.paymentTerms],
  ] as const) {
    if (!values.includes(supplier[field])) throw new Error(`Select a valid ${field}.`);
  }
  catalog.suppliers = [...catalog.suppliers.filter((s) => s.id !== supplier.id), supplier];
  return writeCatalog(catalog);
}
export function saveItem(input: Item) {
  const item = parsed(itemSchema, input);
  const catalog = readCatalog();
  unique(catalog.items, item, ["code", "sku", "barcode"]);
  const existing = catalog.items.find((p) => p.id === item.id);
  for (const [field, key] of [
    ["category", "categories"],
    ["brand", "brands"],
    ["unit", "units"],
    ["warehouse", "warehouses"],
  ] as const) {
    if (!catalog.references[key].includes(item[field])) throw new Error(`Select a valid ${field}.`);
  }
  if (
    item.subcategory &&
    !catalog.references.subcategories.some(
      (s) => s.name === item.subcategory && s.category === item.category,
    )
  )
    throw new Error("Select a subcategory belonging to the selected category.");
  const supplier = catalog.suppliers.find((s) => s.id === item.supplierId);
  if (!supplier || (supplier.status !== "Active" && existing?.supplierId !== item.supplierId))
    throw new Error("Select an active supplier.");
  if (existing) {
    item.stock = existing.stock;
    if (item.warehouse !== existing.warehouse)
      throw new Error(
        "An existing item's warehouse cannot be changed. Register a separate item for another warehouse.",
      );
  }
  catalog.items = [...catalog.items.filter((p) => p.id !== item.id), item];
  return writeCatalog(catalog);
}
export function addReference(key: keyof References, value: string, category = "") {
  const name = required.parse(value);
  const catalog = readCatalog();
  if (key === "subcategories") {
    if (!catalog.references.categories.includes(category))
      throw new Error("Select a parent category first.");
    if (
      catalog.references.subcategories.some(
        (s) => s.category === category && s.name.toLowerCase() === name.toLowerCase(),
      )
    )
      throw new Error("This subcategory already exists.");
    catalog.references.subcategories.push({ category, name });
  } else {
    if (catalog.references[key].some((s) => s.toLowerCase() === name.toLowerCase()))
      throw new Error("This dropdown value already exists.");
    catalog.references[key].push(name);
  }
  return writeCatalog(catalog);
}
export function nextCode(prefix: string, codes: string[]) {
  const next =
    Math.max(
      0,
      ...codes.filter((c) => c.startsWith(prefix)).map((c) => Number(c.slice(prefix.length)) || 0),
    ) + 1;
  return `${prefix}${String(next).padStart(3, "0")}`;
}
export function renameCategory(
  kind: "categories" | "subcategories",
  oldName: string,
  value: string,
  parent = "",
) {
  const name = required.parse(value);
  const catalog = readCatalog();
  if (kind === "categories") {
    if (!catalog.references.categories.includes(oldName))
      throw new Error("Category no longer exists. Reload the list.");
    if (
      catalog.references.categories.some(
        (c) => c !== oldName && c.toLowerCase() === name.toLowerCase(),
      )
    )
      throw new Error("Category already exists.");
    catalog.references.categories = catalog.references.categories.map((c) =>
      c === oldName ? name : c,
    );
    catalog.references.subcategories.forEach((s) => {
      if (s.category === oldName) s.category = name;
    });
    catalog.items.forEach((p) => {
      if (p.category === oldName) p.category = name;
    });
  } else {
    const sub = catalog.references.subcategories.find(
      (s) => s.name === oldName && s.category === parent,
    );
    if (!sub) throw new Error("Subcategory no longer exists. Reload the list.");
    if (
      catalog.references.subcategories.some(
        (s) =>
          s.category === parent &&
          s.name !== oldName &&
          s.name.toLowerCase() === name.toLowerCase(),
      )
    )
      throw new Error("Subcategory already exists.");
    sub.name = name;
    catalog.items.forEach((p) => {
      if (p.category === parent && p.subcategory === oldName) p.subcategory = name;
    });
  }
  return writeCatalog(catalog);
}
export function saveGoodsReceipt(input: GoodsReceipt, post: boolean) {
  const receipt = parsed(receiptSchema, input);
  if (receipt.returns?.length) throw new Error("Use GRN return notes after posting the GRN.");
  if (new Set(receipt.lines.map((line) => line.id)).size !== receipt.lines.length)
    throw new Error("GRN line IDs must be unique.");
  if (receipt.payments?.length)
    throw new Error("Record supplier payments in Supplier Payments after posting the GRN.");
  const catalog = readCatalog();
  const existing = catalog.receipts.find((r) => r.id === receipt.id);
  if (existing?.status === "Posted") throw new Error("This GRN has already been posted.");
  if (!catalog.suppliers.some((s) => s.id === receipt.supplierId && s.status === "Active"))
    throw new Error("Select an active supplier.");
  if (!catalog.references.warehouses.includes(receipt.warehouse))
    throw new Error("Select a warehouse.");
  if (
    catalog.receipts.some(
      (r) =>
        r.id !== receipt.id &&
        r.supplierId === receipt.supplierId &&
        r.supplierInvoice.toLowerCase() === receipt.supplierInvoice.toLowerCase(),
    )
  )
    throw new Error("This supplier invoice is already recorded.");
  const invoices = post ? readInvoices() : [];
  for (const line of receipt.lines) {
    const item = catalog.items.find((p) => p.id === line.productId);
    if (!item || item.status !== "Active" || item.warehouse !== receipt.warehouse)
      throw new Error("All items must be active and belong to the selected warehouse.");
    line.productName = item.name;
    line.productCode = item.code;
    line.productBarcode = item.barcode;
    if (post) {
      const remaining = available(item.id, invoices, catalog.items);
      item.cost =
        Math.round(
          ((remaining * item.cost + line.quantity * line.cost) / (remaining + line.quantity)) * 100,
        ) / 100;
      item.stock += line.quantity;
    }
  }
  receipt.status = post ? "Posted" : "Draft";
  receipt.number =
    existing?.number ??
    nextCode(
      `GRN-${receipt.date.slice(0, 4)}-`,
      catalog.receipts.map((r) => r.number),
    );
  catalog.receipts = [...catalog.receipts.filter((r) => r.id !== receipt.id), receipt];
  return writeCatalog(catalog);
}

export function grnReturnAmount(receipt: GoodsReceipt, entry: GrnReturn) {
  return (
    Math.round(
      entry.lines.reduce(
        (sum, line) =>
          sum +
          Math.round(
            line.quantity * (receipt.lines.find((l) => l.id === line.lineId)?.cost ?? 0) * 100,
          ) /
            100,
        0,
      ) * 100,
    ) / 100
  );
}
export function grnReturnable(receipt: GoodsReceipt, lineId: string) {
  return (
    (receipt.lines.find((line) => line.id === lineId)?.quantity ?? 0) -
    (receipt.returns ?? [])
      .flatMap((entry) => entry.lines)
      .filter((line) => line.lineId === lineId)
      .reduce((sum, line) => sum + line.quantity, 0)
  );
}
export function recordGrnReturn(receiptId: string, input: z.infer<typeof grnReturnInputSchema>) {
  const entry = grnReturnInputSchema.parse(input);
  const catalog = readCatalog();
  const receipt = catalog.receipts.find((r) => r.id === receiptId);
  if (!receipt || receipt.status !== "Posted") throw new Error("Select a posted GRN.");
  if (catalog.receipts.some((r) => r.returns?.some((existing) => existing.id === entry.id)))
    throw new Error("This GRN return has already been recorded.");
  if (entry.date < receipt.date) throw new Error("Return date cannot be before the GRN date.");
  if (new Set(entry.lines.map((l) => l.lineId)).size !== entry.lines.length)
    throw new Error("Select each GRN line only once.");
  const invoices = readInvoices();
  for (const line of entry.lines) {
    const original = receipt.lines.find((l) => l.id === line.lineId);
    if (!original || line.quantity > grnReturnable(receipt, line.lineId))
      throw new Error("Return quantity exceeds the remaining received quantity.");
    const item = catalog.items.find((i) => i.id === original.productId);
    if (!item || item.warehouse !== receipt.warehouse)
      throw new Error("The received item is unavailable in this warehouse.");
    if (line.quantity > available(item.id, invoices, catalog.items))
      throw new Error(`Insufficient available stock to return ${item.name}.`);
    item.stock -= line.quantity;
  }
  const saved: GrnReturn = {
    ...entry,
    number: nextCode(
      `GRNR-${entry.date.slice(0, 4)}-`,
      catalog.receipts.flatMap((r) => (r.returns ?? []).map((e) => e.number)),
    ),
  };
  receipt.returns = [...(receipt.returns ?? []), saved];
  writeCatalog(catalog);
  return receipt;
}

export function supplierReceiptBalance(receipt: GoodsReceipt) {
  const total =
    Math.round(
      receipt.lines.reduce(
        (sum, line) => sum + Math.round(line.quantity * line.cost * 100) / 100,
        0,
      ) * 100,
    ) / 100;
  const paid =
    Math.round((receipt.payments ?? []).reduce((sum, payment) => sum + payment.amount, 0) * 100) /
    100;
  const returned =
    Math.round(
      (receipt.returns ?? []).reduce((sum, entry) => sum + grnReturnAmount(receipt, entry), 0) *
        100,
    ) / 100;
  return { total, paid, returned, balance: Math.round((total - returned - paid) * 100) / 100 };
}
export function recordSupplierPayment(
  receiptId: string,
  input: z.infer<typeof supplierPaymentSchema>,
) {
  const payment = supplierPaymentSchema.parse(input);
  const catalog = readCatalog();
  const receipt = catalog.receipts.find((entry) => entry.id === receiptId);
  if (!receipt || receipt.status !== "Posted") throw new Error("Select a posted GRN.");
  if (
    catalog.receipts.some((entry) => entry.payments?.some((existing) => existing.id === payment.id))
  )
    throw new Error("This payment has already been recorded.");
  if (payment.date < receipt.date) throw new Error("Payment date cannot be before the GRN date.");
  if (payment.amount > supplierReceiptBalance(receipt).balance)
    throw new Error("Payment exceeds the outstanding balance.");
  receipt.payments = [...(receipt.payments ?? []), payment];
  writeCatalog(catalog);
  return receipt;
}

export const bulkItemPatchSchema = z.object({
  code: required,
  changes: itemSchema
    .pick({
      name: true,
      sku: true,
      barcode: true,
      description: true,
      category: true,
      subcategory: true,
      brand: true,
      unit: true,
      cost: true,
      price: true,
      wholesale: true,
      reseller: true,
      reorder: true,
      status: true,
    })
    .partial()
    .strict(),
});
export function bulkUpdateItems(input: z.infer<typeof bulkItemPatchSchema>[]) {
  const patches = z.array(bulkItemPatchSchema).min(1).max(1000).parse(input);
  const original = readCatalog();
  const codes = new Set<string>();
  try {
    for (const patch of patches) {
      const key = patch.code.toLowerCase();
      if (codes.has(key)) throw new Error(`Duplicate item code: ${patch.code}`);
      codes.add(key);
      const item = original.items.find((entry) => entry.code.toLowerCase() === key);
      if (!item) throw new Error(`Unknown item code: ${patch.code}`);
      saveItem(
        itemSchema.parse({
          ...item,
          ...Object.fromEntries(
            Object.entries(patch.changes).filter(([, value]) => value !== undefined),
          ),
        }),
      );
    }
    return readCatalog();
  } catch (error) {
    writeCatalog(original);
    throw error;
  }
}
