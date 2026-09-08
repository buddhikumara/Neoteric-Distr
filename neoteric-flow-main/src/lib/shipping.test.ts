import test from "node:test";
import assert from "node:assert/strict";
import { defaultCatalog } from "./catalog.ts";
import { seedCustomers } from "./customers.ts";
import { saveInvoice, readInvoices, type Invoice } from "./invoices.ts";
import { dispatchDocuments } from "./shipping-documents.ts";
const data = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  value: {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  },
  configurable: true,
});
export const shippingSample: Invoice = {
  id: "shipping-test",
  number: "Assigned on save",
  customerId: seedCustomers[0]!.id,
  date: "2026-09-08",
  dueDate: "2026-09-08",
  status: "Draft",
  warehouse: defaultCatalog().items[0]!.warehouse,
  lines: [
    {
      id: "line-1",
      productId: defaultCatalog().items[0]!.id,
      quantity: 2,
      price: 2650,
      discount: 0,
    },
  ],
  tax: 0,
  paid: 0,
  notes: "",
  orderType: "Online",
  shipping: {
    courier: "Example Courier",
    barcode: "LK000012345678",
    recipient: "Nimal Perera",
    phone: "+94 77 123 4567",
    address: "No. 125, Lake Road\nApartment 4B, Colombo 05\nSri Lanka",
    parcels: 2,
  },
};
test("online order requires complete courier details at confirmation and preserves manual address on reload", () => {
  data.clear();
  assert.throws(
    () =>
      saveInvoice(
        { ...shippingSample, shipping: { ...shippingSample.shipping!, address: "" } },
        true,
      ),
    /Online orders require/,
  );
  assert.equal(readInvoices().length, 0);
  const saved = saveInvoice(shippingSample, true);
  assert.deepEqual(readInvoices()[0]!.shipping, shippingSample.shipping);
  const docs = dispatchDocuments(saved, defaultCatalog(), seedCustomers[0]);
  assert.equal(docs.bag!.barcode, "LK000012345678");
  assert.ok(docs.delivery.party!.includes(shippingSample.shipping!.address));
  assert.deepEqual(docs.delivery.columns, ["No.", "Item / description", "Quantity"]);
  assert.equal(docs.stickers.packing!.parcels, 2);
  assert.notEqual(docs.invoice.party![1], shippingSample.shipping!.address);
  assert.throws(
    () =>
      saveInvoice(
        { ...saved, shipping: { ...saved.shipping!, address: "Changed after confirmation" } },
        true,
      ),
    /finalized/i,
  );
});
test("ordinary invoices keep working and do not offer a courier bag receipt", () => {
  const documents = dispatchDocuments(
    { ...shippingSample, orderType: "Standard" },
    defaultCatalog(),
    seedCustomers[0],
  );
  assert.equal(documents.bag, undefined);
  assert.equal(documents.stickers.packing!.parcels, 1);
  assert.equal(documents.stickers.packing!.address, seedCustomers[0]!.address);
});
