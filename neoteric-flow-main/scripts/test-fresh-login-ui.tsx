import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import * as React from "react";
import { act } from "react";
const dom = new JSDOM('<div id="root"></div>', { url: "https://www.neoterix.lk" });
for (const name of [
  "window",
  "document",
  "Node",
  "HTMLElement",
  "HTMLInputElement",
  "Event",
  "MouseEvent",
  "FormData",
  "sessionStorage",
  "localStorage",
] as const)
  Object.defineProperty(globalThis, name, { configurable: true, value: dom.window[name] });
Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true, BroadcastChannel: undefined });
const { createRoot } = await import("react-dom/client");
const { AuthProvider } = await import("../src/components/AuthProvider");
const { authChannel, authRequest, signIn } = await import("../src/lib/auth-client");
const user = { id: 1, username: "fresh_user", role: "super_admin", companyId: null };
let stored = false;
let submitted: { username: string; password: string } | undefined;
globalThis.fetch = async (_url, init) => {
  assert.equal(init?.credentials, "same-origin");
  if (init?.method === "POST") {
    submitted = JSON.parse(init.body as string);
    stored = true;
    return Response.json({ user });
  }
  return Response.json({ configured: true, user: stored ? user : null });
};
const root = createRoot(document.getElementById("root")!);
try {
  assert.equal(authChannel(), null);
  await act(async () =>
    root.render(
      <AuthProvider>
        <p>Workspace loaded</p>
      </AuthProvider>,
    ),
  );
  // Password managers may populate the DOM without dispatching React input events.
  const set = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!;
  set.call(document.querySelector('input[name="username"]'), "fresh_user");
  set.call(document.querySelector('input[name="password"]'), "autofilled-password");
  await act(async () =>
    document
      .querySelector("form")!
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
  );
  assert.equal(submitted?.username, "fresh_user");
  assert.equal(submitted?.password, "autofilled-password");
  assert.match(document.body.textContent!, /Workspace loaded/);
  await act(async () => root.unmount());
  globalThis.fetch = async (_url, init) =>
    Response.json({ configured: true, user: init?.method === "POST" ? user : null });
  await assert.rejects(() => signIn({ action: "login" }), /did not retain/);
  globalThis.fetch = async () => new Response("Proxy error", { status: 502 });
  await assert.rejects(() => authRequest(), /HTTP 502/);
  globalThis.fetch = async () =>
    Response.json(
      { error: "Session creation failed" },
      { status: 503, headers: { "x-neoteric-auth-trace": "abcdef123456" } },
    );
  await assert.rejects(() => authRequest(), /Reference: abcdef123456/);
  globalThis.fetch = async (_url, init) =>
    init?.method === "POST"
      ? Response.json(
          { error: "Too many attempts", retryAfter: 60 },
          { status: 429, headers: { "retry-after": "60" } },
        )
      : Response.json({ configured: true, user: null });
  const limitedRoot = createRoot(document.getElementById("root")!);
  try {
    await act(async () =>
      limitedRoot.render(
        <AuthProvider>
          <p>Workspace loaded</p>
        </AuthProvider>,
      ),
    );
    set.call(document.querySelector('input[name="username"]'), "fresh_user");
    set.call(document.querySelector('input[name="password"]'), "wrong-password");
    await act(async () =>
      document
        .querySelector("form")!
        .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
    );
    const retry = [...document.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Try again in"),
    );
    assert.ok(retry?.disabled);
    assert.match(retry.textContent!, /1:00/);
  } finally {
    await act(async () => limitedRoot.unmount());
  }
  console.log(
    "PASS: fresh login with DOM-only autofill and no BroadcastChannel; cookie loss, proxy errors and trace references are visible.",
  );
} finally {
  dom.window.close();
}
