import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { databasePool } from "../src/lib/database.server.ts";
const base = process.argv[2] || "http://localhost:8080";
const username = `test-${randomBytes(8).toString("hex")}`;
const password = randomBytes(24).toString("hex");
const pool = databasePool();
async function post(input: unknown, cookie = "", origin = base) {
  return fetch(`${base}/api/auth`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Neoteric-Request": "1", origin, cookie },
    body: JSON.stringify(input),
  });
}
try {
  const status = await (await fetch(`${base}/api/auth`)).json();
  assert.equal(
    status.configured,
    false,
    "Run bootstrap test only on an installation without an existing administrator.",
  );
  assert.equal((await fetch(`${base}/api/database`)).status, 401);
  assert.equal((await post({ action: "setup", username, password: "short" })).status, 400);
  const setup = await post({ action: "setup", username, password });
  assert.equal(setup.status, 200);
  const cookie = setup.headers.get("set-cookie")!.split(";")[0]!;
  assert.match(setup.headers.get("set-cookie")!, /HttpOnly/);
  assert.equal((await fetch(`${base}/api/database`, { headers: { cookie } })).status, 200);
  assert.equal((await post({ action: "setup", username: "replacement", password })).status, 409);
  assert.equal((await post({ action: "login", username, password: "wrong" })).status, 401);
  assert.equal((await post({ action: "logout" }, cookie, "https://example.com")).status, 403);
  assert.equal((await post({ action: "logout" }, cookie)).status, 200);
  assert.equal((await fetch(`${base}/api/database`, { headers: { cookie } })).status, 401);
  const login = await post({ action: "login", username, password });
  assert.equal(login.status, 200);
  const nextCookie = login.headers.get("set-cookie")!.split(";")[0]!;
  const loggedIn = await (
    await fetch(`${base}/api/auth`, { headers: { cookie: nextCookie } })
  ).json();
  assert.equal(loggedIn.user.username, username);
  await pool.query(
    "UPDATE app_sessions SET expires_at=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 HOUR) WHERE user_id=(SELECT id FROM app_users WHERE username=?)",
    [username],
  );
  assert.equal(
    (await fetch(`${base}/api/database`, { headers: { cookie: nextCookie } })).status,
    401,
  );
  console.log(
    "PASS: first-admin setup, password validation, authenticated database access, setup lock, rejected wrong password, logout CSRF check, session revocation, repeat login and session expiry.",
  );
} finally {
  await pool.execute(
    "DELETE FROM app_sessions WHERE user_id=(SELECT id FROM app_users WHERE username=?)",
    [username],
  );
  await pool.execute("DELETE FROM app_users WHERE username=?", [username]);
  await pool.end();
}
