import assert from "node:assert/strict";
import { connectDatabase, saveCustomer } from "../src/lib/database-client.ts";
import { defaultCompany } from "../src/lib/company.ts";
import { seedCustomers } from "../src/lib/customers.ts";
import { memoryStore } from "../src/lib/storage.ts";
import { recordStore } from "../src/lib/storage.ts";

Object.assign(globalThis, { window: new EventTarget(), sessionStorage: memoryStore({}) });
const state = (revision: number) => ({
  revision,
  browserImported: true,
  data: { "neoteric-companies-v1": JSON.stringify([defaultCompany]) },
});
const requests: RequestInit[] = [];
const replies = [
  Response.json(state(1)),
  Response.json({ error: "Records changed" }, { status: 409 }),
  Response.json(state(2)),
  Response.json({ ...state(3), result: seedCustomers[0] }),
  new Response("<html>Proxy failure</html>", { status: 502 }),
  Response.json(state(3)),
  Response.json({ ...state(4), result: seedCustomers[0] }),
];
globalThis.fetch = async (_url, init) => {
  requests.push(init ?? {});
  assert.ok(replies.length, "Unexpected request / automatic save retry");
  return replies.shift()!;
};
await connectDatabase();
await assert.rejects(saveCustomer(seedCustomers[0]!), /form is still open/);
assert.equal(requests.filter((r) => r.method === "POST").length, 1);
assert.equal((await saveCustomer(seedCustomers[0]!)).id, seedCustomers[0]!.id);
assert.equal(JSON.parse(requests[3]!.body as string).revision, 2);
await assert.rejects(saveCustomer(seedCustomers[0]!), /HTTP 502/);
await assert.rejects(saveCustomer(seedCustomers[0]!), /previous save could not be verified/);
await connectDatabase();
await saveCustomer(seedCustomers[0]!);
assert.equal(replies.length, 0);
globalThis.fetch = async () =>
  Response.json({
    revision: 5,
    browserImported: true,
    partial: true,
    data: { "neoteric-customers-v1": JSON.stringify([seedCustomers[0]]) },
    result: seedCustomers[0],
  });
await saveCustomer(seedCustomers[0]!);
assert.ok(
  recordStore.getItem("neoteric-companies-v1"),
  "A compact save response preserves unchanged companies",
);
assert.ok(recordStore.getItem("neoteric-customers-v1"));
// Simulate a request that never receives headers, without waiting 45 seconds.
const originalTimeout = globalThis.setTimeout;
let expire: (() => void) | undefined;
globalThis.setTimeout = ((callback: () => void) => {
  expire = callback;
  return originalTimeout(() => {}, 60_000);
}) as typeof setTimeout;
// Some stalled response readers never settle even when their signal is aborted.
globalThis.fetch = async () => new Promise(() => {});
try {
  const pending = saveCustomer(seedCustomers[0]!);
  const rejected = assert.rejects(pending, /45 seconds/);
  assert.ok(expire);
  expire();
  await rejected;
  await assert.rejects(saveCustomer(seedCustomers[0]!), /previous save could not be verified/);
} finally {
  globalThis.setTimeout = originalTimeout;
}
console.log(
  "PASS: stale-session refresh without replay, revised saves, proxy errors, and save lock release.",
);
