import assert from "node:assert/strict";
import { randomBytes, scryptSync } from "node:crypto";
import { databasePool } from "../src/lib/database.server.ts";

const base = "http://127.0.0.1:8080";
const pool = databasePool();
const id = 1000000000 + Math.floor(Math.random() * 900000000);
const username = `http_test_${id}`;
const password = randomBytes(24).toString("hex");
const salt = randomBytes(16).toString("hex");
async function request(path: string, init: RequestInit = {}) {
  const started = Date.now();
  const response = await fetch(`${base}${path}`, {
    ...init,
    signal: AbortSignal.timeout(20000),
  });
  const body = await response.json();
  console.log(`${init.method || "GET"} ${path}: HTTP ${response.status}, ${Date.now() - started}ms`);
  assert.equal(response.status, 200, body.error);
  return { response, body };
}
try {
  await pool.execute(
    "INSERT INTO app_users(id,username,password_hash,role,active) VALUES(?,?,?,'super_admin',TRUE)",
    [id, username, `${salt}:${scryptSync(password, salt, 64).toString("hex")}`],
  );
  const { response, body } = await request("/api/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Neoteric-Request": "1", origin: base },
    body: JSON.stringify({ action: "login", username, password }),
  });
  assert.equal(body.user.id, id);
  const cookie = response.headers.get("set-cookie")!.split(";")[0]!;
  const verified = await request("/api/auth", { headers: { cookie } });
  assert.equal(verified.body.user.id, id);
  const records = await request("/api/database", { headers: { cookie } });
  assert.ok(records.body.data);
  console.log("PASS: HTTP login, session verification and workspace loading. Temporary account removed on exit.");
} finally {
  await pool.execute("DELETE FROM app_sessions WHERE user_id=?", [id]);
  await pool.execute("DELETE FROM app_users WHERE id=?", [id]);
  await pool.end();
}
