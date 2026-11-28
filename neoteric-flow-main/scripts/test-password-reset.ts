import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { databasePool } from "../src/lib/database.server.ts";
import { handlePasswordReset } from "../src/lib/password-reset.server.ts";
import { handleNotifications } from "../src/lib/notifications.server.ts";
const pool = databasePool();
const id = 1000000000 + Math.floor(Math.random() * 900000000);
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const original = "test-original-hash";
const token = randomBytes(32).toString("hex");
const session = randomBytes(32).toString("hex");
const oldOrigin = process.env["APP_ORIGIN"];
process.env["APP_ORIGIN"] = "https://neoterix.lk";
const post = (body: unknown, origin = "https://neoterix.lk") =>
  handlePasswordReset(
    new Request("https://neoterix.lk/api/password-reset", {
      method: "POST",
      headers: { origin, "x-neoteric-request": "1" },
      body: JSON.stringify(body),
    }),
  );
try {
  await pool.execute(
    "INSERT INTO app_users(id,username,password_hash,name,email,role,active) VALUES(?,?,?,'Reset test','reset-test@example.invalid','staff',TRUE)",
    [id, `reset_test_${id}`, original],
  );
  await pool.execute(
    "INSERT INTO app_sessions(token_hash,user_id,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))",
    [hash(session), id],
  );
  await pool.execute(
    "INSERT INTO password_resets(token_hash,user_id,password_fingerprint,expires_at) VALUES(?,?,?,DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 MINUTE))",
    [hash(token), id, hash(original)],
  );
  const body = { action: "reset", token, password: randomBytes(18).toString("hex") };
  assert.equal(
    (await handleNotifications(new Request("https://neoterix.lk/api/notifications"))).status,
    401,
  );
  const foreignInvoice = new Request("https://neoterix.lk/api/notifications", {
    method: "POST",
    headers: {
      origin: "https://neoterix.lk",
      "x-neoteric-request": "1",
      cookie: `neoteric_session=${session}`,
    },
    body: JSON.stringify({ companyId: "other-company", invoiceId: "other-invoice" }),
  });
  assert.equal(
    (await handleNotifications(foreignInvoice)).status,
    403,
    "Cross-company email rejected",
  );
  assert.equal((await post(body, "https://wrong.example")).status, 403);
  assert.equal((await post(body)).status, 400, "Expired token rejected");
  await pool.execute(
    "UPDATE password_resets SET expires_at=DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR) WHERE user_id=?",
    [id],
  );
  assert.equal((await post({ ...body, password: "short" })).status, 400);
  const responses = await Promise.all([post(body), post(body)]);
  assert.deepEqual(
    responses.map((response) => response.status).sort(),
    [200, 400],
    "Token may only be used once, including concurrent submissions",
  );
  const [sessions] = await pool.execute("SELECT token_hash FROM app_sessions WHERE user_id=?", [
    id,
  ]);
  assert.equal((sessions as unknown[]).length, 0);
  assert.equal((await post(body)).status, 400, "Replay rejected");
  console.log(
    "Password reset: expiry, origin, password validation, concurrent single-use and session revocation passed.",
  );
} finally {
  await pool.execute("DELETE FROM password_resets WHERE user_id=?", [id]);
  await pool.execute("DELETE FROM app_sessions WHERE user_id=?", [id]);
  await pool.execute("DELETE FROM app_users WHERE id=? AND username=?", [id, `reset_test_${id}`]);
  await pool.end();
  if (oldOrigin === undefined) delete process.env["APP_ORIGIN"];
  else process.env["APP_ORIGIN"] = oldOrigin;
}
