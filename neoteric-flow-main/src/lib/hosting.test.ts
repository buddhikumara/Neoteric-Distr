import { test } from "node:test";
import assert from "node:assert/strict";
import { allowedHost, canonicalHostingRedirect, normalizeHostingRequest } from "./hosting.server.ts";

test("cPanel normalization preserves bodies and origin checks and rejects other hosts", async () => {
  const oldOrigin = process.env["APP_ORIGIN"];
  const oldProxy = process.env["CPANEL_HTTPS_PROXY"];
  try {
    process.env["APP_ORIGIN"] = "https://neoterix.lk";
    process.env["CPANEL_HTTPS_PROXY"] = "1";
    assert.equal(canonicalHostingRedirect(new Request("http://www.neoterix.lk/api/auth?test=1"))?.headers.get("location"), "https://neoterix.lk/api/auth?test=1");
    assert.equal(canonicalHostingRedirect(new Request("http://evil.example/")), undefined);
    assert.equal(canonicalHostingRedirect(new Request("http://www.neoterix.lk/api/auth", { method: "POST" })), undefined);
    const incoming = new Request("http://neoterix.lk/api/auth?test=1", {
      method: "POST",
      headers: { origin: "https://evil.example" },
      body: "test-body",
    });
    const normalized = normalizeHostingRequest(incoming);
    assert.equal(normalized.url, "https://neoterix.lk/api/auth?test=1");
    assert.equal(await normalized.text(), "test-body");
    assert.equal(normalized.method, "POST");
    assert.equal(normalized.headers.get("origin"), "https://evil.example");
    assert.equal(allowedHost(normalized), true);
    const wrongHost = new Request("http://evil.example/api/auth", {
      headers: { "x-forwarded-host": "neoterix.lk", "x-forwarded-proto": "https" },
    });
    assert.equal(allowedHost(normalizeHostingRequest(wrongHost)), false);
    process.env["CPANEL_HTTPS_PROXY"] = "0";
    assert.equal(allowedHost(normalizeHostingRequest(new Request("http://neoterix.lk"))), false);
  } finally {
    if (oldOrigin === undefined) delete process.env["APP_ORIGIN"];
    else process.env["APP_ORIGIN"] = oldOrigin;
    if (oldProxy === undefined) delete process.env["CPANEL_HTTPS_PROXY"];
    else process.env["CPANEL_HTTPS_PROXY"] = oldProxy;
  }
});
