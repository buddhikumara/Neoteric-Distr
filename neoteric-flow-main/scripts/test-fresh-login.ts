import assert from "node:assert/strict";
import { randomBytes, scryptSync } from "node:crypto";
import { databasePool } from "../src/lib/database.server.ts";
import { handleAuthRequest } from "../src/lib/auth.server.ts";
import { normalizeHostingRequest } from "../src/lib/hosting.server.ts";
const pool = databasePool();
const id = 1000000000 + Math.floor(Math.random() * 900000000);
const username = `fresh_test_${id}`;
const password = randomBytes(20).toString("hex");
const salt = randomBytes(16).toString("hex");
const oldOrigin = process.env.APP_ORIGIN;
const oldProxy = process.env.CPANEL_HTTPS_PROXY;
process.env.APP_ORIGIN = "https://www.neoterix.lk";
process.env.CPANEL_HTTPS_PROXY = "1";
const request = (body?: unknown, cookie = "", origin = "https://www.neoterix.lk") =>
  handleAuthRequest(
    normalizeHostingRequest(
      new Request("http://www.neoterix.lk/api/auth", {
        method: body ? "POST" : "GET",
        headers: { origin, "x-neoteric-request": "1", cookie },
        ...(body ? { body: JSON.stringify(body) } : {}),
      }),
    ),
  );
try {
  await pool.execute(
    "INSERT INTO app_users(id,username,password_hash,role,active) VALUES(?,?,?,'super_admin',TRUE)",
    [id, username, `${salt}:${scryptSync(password, salt, 64).toString("hex")}`],
  );
  assert.equal((await (await request()).json()).user, null);
  const cookies: string[] = [];
  for (let device = 0; device < 3; device++) {
    const login = await request({ action: "login", username, password });
    assert.equal(login.status, 200);
    const header = login.headers.get("set-cookie")!;
    assert.match(header, /HttpOnly/);
    assert.match(header, /Secure/);
    assert.match(header, /SameSite=Strict/);
    cookies.push(header.split(";")[0]!);
    const reload = await request(undefined, cookies[device]);
    assert.equal((await reload.json()).user.id, id);
  }
  assert.equal(new Set(cookies).size, 3);
  for (const cookie of cookies)
    assert.equal((await (await request(undefined, cookie)).json()).user.id, id);
  assert.equal(
    (await request({ action: "login", username, password }, "", "https://evil.example")).status,
    403,
  );
  await request({ action: "logout" }, cookies[0]);
  assert.equal((await (await request(undefined, cookies[0])).json()).user, null);
  assert.equal((await (await request(undefined, cookies[1])).json()).user.id, id);
  await pool.execute("UPDATE app_users SET password_hash='invalid-imported-hash' WHERE id=?", [id]);
  assert.equal((await request({ action: "login", username, password })).status, 401);
  for (let attempt = 0; attempt < 4; attempt++)
    assert.equal(
      (await request({ action: "login", username, password: "wrong-password" })).status,
      401,
    );
  const blocked = await request({ action: "login", username, password });
  assert.equal(blocked.status, 429);
  const retryAfter = Number(blocked.headers.get("retry-after"));
  assert.ok(retryAfter > 0 && retryAfter <= 900);
  assert.equal((await blocked.json()).retryAfter, retryAfter);
  assert.equal(
    (await (await request(undefined, cookies[1])).json()).user.id,
    id,
    "Lockout does not invalidate existing sessions",
  );
  console.log(
    "PASS: three fresh devices sign in independently behind HTTPS proxy, cookies persist, logout is isolated, invalid hashes and foreign origins are rejected.",
  );
} finally {
  await pool.execute("DELETE FROM app_sessions WHERE user_id=?", [id]);
  await pool.execute("DELETE FROM app_users WHERE id=?", [id]);
  await pool.end();
  if (oldOrigin === undefined) delete process.env.APP_ORIGIN;
  else process.env.APP_ORIGIN = oldOrigin;
  if (oldProxy === undefined) delete process.env.CPANEL_HTTPS_PROXY;
  else process.env.CPANEL_HTTPS_PROXY = oldProxy;
}
