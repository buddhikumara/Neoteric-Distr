import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import * as React from "react";
import { act } from "react";
import { useLayoutMode } from "../src/hooks/use-layout-mode";
const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost" });
Object.assign(globalThis, { React, window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true });
let resize: (() => void) | undefined;
const media = { matches: true, addEventListener(_name: string, fn: () => void) { resize = fn; }, removeEventListener() {} };
Object.assign(globalThis, { matchMedia: () => media });
const { createRoot } = await import("react-dom/client");
let layout: ReturnType<typeof useLayoutMode>;
function Probe() { layout = useLayoutMode(); return <input defaultValue="unsaved draft" />; }
const root = createRoot(document.getElementById("root")!);
try {
  await act(async () => root.render(<Probe />));
  assert.equal(layout!.mobile, true);
  const input = document.querySelector("input")!;
  input.value = "keep this draft";
  await act(async () => layout.changeMode("desktop"));
  assert.equal(layout!.mobile, false);
  assert.equal(localStorage.getItem("neoteric-layout-mode"), "desktop");
  assert.equal(document.querySelector("input"), input);
  assert.equal(input.value, "keep this draft");
  await act(async () => { layout.changeMode("mobile"); media.matches = false; resize!(); });
  assert.equal(layout!.mobile, true);
  await act(async () => layout.changeMode("auto"));
  assert.equal(layout!.mobile, false);
  console.log("PASS: mobile auto selection, forced modes, saved preference and form preservation.");
} finally { await act(async () => root.unmount()); dom.window.close(); }
