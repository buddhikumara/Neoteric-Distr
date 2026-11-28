import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import * as React from "react";
import { act } from "react";
import { toast } from "sonner";
const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost" });
for (const name of ["window", "document", "Node", "HTMLElement", "HTMLInputElement", "Event", "MouseEvent", "FocusEvent", "sessionStorage", "localStorage"] as const)
  Object.defineProperty(globalThis, name, { configurable: true, value: dom.window[name] });
Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true });
const { createRoot } = await import("react-dom/client");
const { Invoices } = await import("../src/components/Invoices");
const { AuthContext } = await import("../src/hooks/use-auth");
const { connectDatabase } = await import("../src/lib/database-client");
const { defaultCompany } = await import("../src/lib/company");
const { defaultCatalog } = await import("../src/lib/catalog");
const { seedCustomers } = await import("../src/lib/customers");
const catalog = defaultCatalog();
const data = {
  "neoteric-companies-v1": JSON.stringify([defaultCompany]),
  "neoteric-catalog-v1": JSON.stringify(catalog),
  "neoteric-customers-v1": JSON.stringify(seedCustomers),
  "neoteric-invoices-v1": "[]",
};
let submitted: any;
let finishSave: (() => void) | undefined;
globalThis.fetch = async (_url, init) => {
  if (!init?.method) return Response.json({ data, revision: 1, browserImported: true });
  submitted = JSON.parse(init.body as string);
  const saved = { ...submitted.args[0], number: "INV-TEST-00001", status: "Draft" };
  return new Promise<Response>((resolve) => {
    finishSave = () => resolve(Response.json({ data: { ...data, "neoteric-invoices-v1": JSON.stringify([saved]) }, revision: 2, result: saved }));
  });
};
await connectDatabase();
const root = createRoot(document.getElementById("root")!);
const button = (text: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === text)!;
try {
  await act(async () => root.render(<AuthContext.Provider value={{ id: 1, username: "test", role: "staff", companyId: "default" }}><Invoices create go={() => {}} /></AuthContext.Provider>));
  await act(async () => button("Save draft").click());
  assert.match(String(toast.getHistory().at(-1)?.description), /Select a customer/);
  assert.equal(submitted, undefined);
  const customer = [...document.querySelectorAll("select")].find((s) => s.textContent?.includes("Select customer"))!;
  await act(async () => { customer.value = seedCustomers[0]!.id; customer.dispatchEvent(new Event("change", { bubbles: true })); });
  await act(async () => button("Save draft").click());
  assert.match(String(toast.getHistory().at(-1)?.description), /at least one item/);
  const search = document.querySelector<HTMLInputElement>('[role="combobox"]')!;
  await act(async () => search.focus());
  await act(async () => document.querySelector<HTMLElement>('[role="option"]')!.click());
  await act(async () => button("Add to Grid").click());
  await act(async () => button("Save draft").click());
  assert.equal(submitted.command, "saveInvoice");
  assert.equal(submitted.args[1], false);
  assert.equal(submitted.args[0].lines.length, 1);
  assert.ok(button("Saving draft…").disabled);
  await act(async () => finishSave!());
  assert.match(String(toast.getHistory().at(-1)?.description), /Draft INV-TEST-00001 saved/);
  assert.equal(button("Save draft").disabled, false);
  console.log("PASS: invoice validation popups, item selection, draft POST, busy label and saved popup.");
} finally {
  await act(async () => root.unmount());
  dom.window.close();
}
