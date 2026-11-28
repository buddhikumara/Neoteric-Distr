import type { Item, GoodsReceipt } from "./catalog.ts";
import { available, type Invoice } from "./invoices.ts";

const normalized = (value: string) => value.trim().toLocaleLowerCase();
export function searchItems(items: Item[], warehouse: string, query: string) {
  const term = normalized(query);
  const words = term.split(/\s+/).filter(Boolean);
  return items
    .filter(
      (p) =>
        p.status === "Active" &&
        p.warehouse === warehouse &&
        words.every((w) => normalized(`${p.name} ${p.code} ${p.barcode} ${p.sku}`).includes(w)),
    )
    .sort((a, b) => {
      const rank = (p: Item) =>
        [p.code, p.barcode, p.sku].some((v) => v && normalized(v) === term)
          ? 0
          : normalized(p.name) === term
            ? 1
            : normalized(p.name).startsWith(term)
              ? 2
              : 3;
      return rank(a) - rank(b) || a.name.localeCompare(b.name);
    });
}
export function resolveTypedItem(matches: Item[], query: string) {
  const exact = matches.filter((p) =>
    [p.code, p.barcode, p.sku, p.name].some((v) => v && normalized(v) === normalized(query)),
  );
  return exact.length === 1
    ? exact[0]
    : exact.length === 0 && matches.length === 1
      ? matches[0]
      : undefined;
}
function validateAddition(item: Item, quantity: number, warehouse: string) {
  if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 1e6)
    throw new Error("Enter a whole quantity from 1 to 1,000,000.");
  if (item.status !== "Active" || item.warehouse !== warehouse)
    throw new Error("Select an active item from the current warehouse.");
}
export function invoicePrice(item: Item, customerType: Invoice["customerType"]) {
  if (customerType === "Reseller") return item.reseller;
  return customerType === "Wholesale" ? item.wholesale : item.price;
}
export function changeInvoiceCustomerType(
  invoice: Invoice,
  customerType: "Retail" | "Wholesale" | "Reseller",
  products: Item[],
): Invoice {
  if (invoice.status !== "Draft") throw new Error("Only draft invoices can be edited.");
  return {
    ...invoice,
    customerType,
    lines: invoice.lines.map((line) => {
      const item = products.find((product) => product.id === line.productId);
      if (!item) throw new Error("An invoice item could not be found. Reload the invoice.");
      return { ...line, price: invoicePrice(item, customerType) };
    }),
  };
}
export function addInvoiceItem(
  invoice: Invoice,
  item: Item,
  quantity: number,
  invoices: Invoice[],
  products: Item[],
  allowOrderShortage = false,
): Invoice {
  if (invoice.status !== "Draft") throw new Error("Only draft invoices can be edited.");
  validateAddition(item, quantity, invoice.warehouse ?? "Main Warehouse");
  const inGrid = invoice.lines
    .filter((l) => l.productId === item.id)
    .reduce((sum, l) => sum + l.quantity, 0);
  const remaining = available(item.id, invoices, products) - inGrid;
  if (!Number.isFinite(inGrid))
    throw new Error("Correct the quantities already in the grid before adding another item.");
  if (
    quantity > remaining &&
    !invoice.allowNegativeStock &&
    !(allowOrderShortage && invoice.source === "Order Collection")
  )
    throw new Error(
      `Only ${Math.max(0, remaining)} more ${item.unit} of ${item.name} can be added.`,
    );
  const price = invoicePrice(item, invoice.customerType);
  const match = invoice.lines.find(
    (l) => l.productId === item.id && l.price === price && l.discount === 0 && !l.notes?.trim(),
  );
  if (match && match.quantity + quantity > 1e6)
    throw new Error("Each invoice line supports at most 1,000,000 units.");
  return {
    ...invoice,
    lines: match
      ? invoice.lines.map((l) =>
          l.id === match.id ? { ...l, quantity: l.quantity + quantity } : l,
        )
      : [
          ...invoice.lines,
          {
            id: crypto.randomUUID(),
            productId: item.id,
            productName: item.name,
            productCode: item.code,
            quantity,
            price,
            discount: 0,
          },
        ],
  };
}
export function addReceiptItem(receipt: GoodsReceipt, item: Item, quantity: number): GoodsReceipt {
  if (receipt.status !== "Draft") throw new Error("Posted GRNs cannot be edited.");
  validateAddition(item, quantity, receipt.warehouse);
  const match = receipt.lines.find((l) => l.productId === item.id && l.cost === item.cost);
  if (match && (!Number.isFinite(match.quantity) || match.quantity + quantity > 1e6))
    throw new Error("Correct the existing quantity; each line supports at most 1,000,000 units.");
  return {
    ...receipt,
    lines: match
      ? receipt.lines.map((l) =>
          l.id === match.id ? { ...l, quantity: l.quantity + quantity } : l,
        )
      : [
          ...receipt.lines,
          { id: crypto.randomUUID(), productId: item.id, quantity, cost: item.cost },
        ],
  };
}
