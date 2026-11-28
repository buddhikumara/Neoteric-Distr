import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import * as React from "react";
import { act, useState } from "react";
const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost" });
for (const name of [
  "window",
  "document",
  "Node",
  "HTMLElement",
  "HTMLInputElement",
  "HTMLTextAreaElement",
  "Event",
  "MouseEvent",
  "sessionStorage",
  "localStorage",
] as const)
  Object.defineProperty(globalThis, name, { configurable: true, value: dom.window[name] });
Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true });
const { createRoot } = await import("react-dom/client");
const { GrnReturns } = await import("../src/components/GrnReturns");
const { AuthContext } = await import("../src/hooks/use-auth");
const { connectDatabase } = await import("../src/lib/database-client");
const { defaultCompany } = await import("../src/lib/company");
const { defaultCatalog } = await import("../src/lib/catalog");
const catalog = defaultCatalog();
const receipt = {
  id: "grn",
  number: "GRN-001",
  date: "2026-09-13",
  supplierId: catalog.suppliers[0]!.id,
  supplierInvoice: "REF",
  warehouse: "Main Warehouse",
  status: "Posted" as const,
  notes: "",
  lines: [
    {
      id: "line",
      productId: catalog.items[0]!.id,
      productName: "Test item",
      quantity: 3,
      cost: 10,
    },
  ],
};
const data = {
  "neoteric-companies-v1": JSON.stringify([defaultCompany]),
  "neoteric-catalog-v1": JSON.stringify({ ...catalog, receipts: [receipt] }),
};
let submitted: {
  command: string;
  args: [
    string,
    { id: string; date: string; reason: string; lines: { lineId: string; quantity: number }[] },
  ];
};
let fail = true;
globalThis.fetch = async (_url, init) => {
  if (!init?.method) return Response.json({ data, revision: 1, browserImported: true });
  submitted = JSON.parse(init.body as string);
  if (fail) return Response.json({ error: "Insufficient available stock" }, { status: 400 });
  const saved = { ...receipt, returns: [{ ...submitted.args[1], number: "GRNR-2026-001" }] };
  return Response.json({
    data: { ...data, "neoteric-catalog-v1": JSON.stringify({ ...catalog, receipts: [saved] }) },
    revision: 2,
    result: saved,
  });
};
await connectDatabase();
const root = createRoot(document.getElementById("root")!);
function Harness() {
  const [current, setCurrent] = useState<import("../src/lib/catalog").GoodsReceipt>(receipt);
  return <GrnReturns receipt={current} catalog={catalog} onSaved={setCurrent} />;
}
async function click(label: string) {
  const button = [...document.querySelectorAll("button")].find((b) => b.textContent === label);
  assert.ok(button, `Missing button ${label}`);
  await act(async () => button.click());
}
async function input(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const prototype =
    element.tagName === "TEXTAREA"
      ? dom.window.HTMLTextAreaElement.prototype
      : dom.window.HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, "value")!.set!.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
try {
  await act(async () =>
    root.render(
      <AuthContext.Provider
        value={{ id: 1, username: "test", role: "staff", companyId: "default" }}
      >
        <Harness />
      </AuthContext.Provider>,
    ),
  );
  await click("New GRN return note");
  await input(document.querySelector('input[type="number"]')!, "1");
  await input(document.querySelector("textarea")!, "Damaged packaging");
  await click("Post return & reduce stock");
  assert.match(document.body.textContent!, /Insufficient available stock/);
  assert.equal(document.querySelector("textarea")!.value, "Damaged packaging");
  fail = false;
  await click("Post return & reduce stock");
  assert.equal(submitted!.command, "recordGrnReturn");
  assert.equal(submitted!.args[1].lines[0]!.quantity, 1);
  assert.match(document.body.textContent!, /GRNR-2026-001/);
  assert.match(document.body.textContent!, /Stock and supplier balance updated/);
  assert.ok([...document.querySelectorAll("button")].some((b) => b.textContent === "Download PDF"));
  console.log(
    "PASS: GRN return entry, save error preserves form, posting, return history and PDF action.",
  );
} finally {
  await act(async () => root.unmount());
  dom.window.close();
}
