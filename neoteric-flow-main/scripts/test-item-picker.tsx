import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { act } from "react";
import * as React from "react";
Object.assign(globalThis, { React });

test("touch blur preserves options; selection and adding work without blocking scrolling", async () => {
  const dom = new JSDOM('<div id="root"></div><button id="outside">Outside</button>', { url: "http://localhost" });
  for (const name of ["window", "document", "Node", "HTMLElement", "HTMLInputElement", "Event", "MouseEvent", "FocusEvent"] as const)
    Object.defineProperty(globalThis, name, { configurable: true, value: dom.window[name] });
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = await import("react-dom/client");
  const { ItemPicker } = await import("../src/components/ItemPicker");
  const { defaultCatalog } = await import("../src/lib/catalog");
  const item = defaultCatalog().items[0]!;
  const added: Array<{ id: string; quantity: number }> = [];
  const root = createRoot(document.getElementById("root")!);
  try {
    await act(async () => root.render(<ItemPicker items={[item]} warehouse={item.warehouse} onAdd={(entry, quantity) => added.push({ id: entry.id, quantity })} />));
    const input = document.querySelector<HTMLInputElement>('input[role="combobox"]')!;
    await act(async () => input.focus());
    assert.ok(document.querySelector('[role="option"]'));
    const option = document.querySelector<HTMLElement>('[role="option"]')!;
    const down = new dom.window.Event("pointerdown", { bubbles: true, cancelable: true });
    await act(async () => { option.dispatchEvent(down); input.blur(); });
    assert.equal(down.defaultPrevented, false, "Touch scrolling must not be cancelled");
    assert.ok(document.querySelector('[role="option"]'), "Blur must not remove the target before click");
    await act(async () => option.click());
    assert.equal(input.value, item.name);
    assert.equal(document.querySelector('[role="listbox"]'), null);
    assert.equal(added.length, 0, "Selection does not silently add a line");
    const add = [...document.querySelectorAll("button")].find((button) => button.textContent === "Add to Grid")!;
    await act(async () => add.click());
    assert.deepEqual(added, [{ id: item.id, quantity: 1 }]);
    await act(async () => { input.blur(); input.focus(); });
    assert.ok(document.querySelector('[role="listbox"]'));
    await act(async () => document.getElementById("outside")!.dispatchEvent(new dom.window.Event("pointerdown", { bubbles: true })));
    assert.equal(document.querySelector('[role="listbox"]'), null);
  } finally { await act(async () => root.unmount()); dom.window.close(); }
});
