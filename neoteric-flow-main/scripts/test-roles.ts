import assert from "node:assert/strict";
import { randomBytes, scryptSync } from "node:crypto";
import type { RowDataPacket } from "mysql2/promise";
import { databasePool } from "../src/lib/database.server.ts";
import { defaultCompany } from "../src/lib/company.ts";
const base = "http://localhost:8080";
const prefix = `role-test-${randomBytes(6).toString("hex")}`;
const password = randomBytes(24).toString("hex");
const companyA = `${prefix}-a`,
  companyB = `${prefix}-b`;
const pool = databasePool();
async function request(path: string, cookie = "", input?: unknown) {
  const response = await fetch(
    `${base}${path}`,
    input === undefined
      ? { headers: { cookie } }
      : {
          method: "POST",
          headers: {
            cookie,
            origin: base,
            "Content-Type": "application/json",
            "X-Neoteric-Request": "1",
          },
          body: JSON.stringify(input),
        },
  );
  if (!response.headers.get("content-type")?.includes("application/json"))
    throw new Error(`Unexpected HTTP ${response.status} at ${path}`);
  return {
    status: response.status,
    body: await response.json(),
    cookie: response.headers.get("set-cookie")?.split(";")[0] ?? "",
  };
}
async function login(username: string, pass = password) {
  return request("/api/auth", "", { action: "login", username, password: pass });
}
async function command(cookie: string, companyId: string, name: string, args: unknown[]) {
  const state = await request("/api/database", cookie);
  assert.equal(state.status, 200);
  return request("/api/database", cookie, {
    companyId,
    command: name,
    args,
    revision: state.body.revision,
  });
}
const adminName = `${prefix}-root`;
const createdUsers: string[] = [adminName];
try {
  const db = await pool.getConnection();
  try {
    await db.beginTransaction();
    await db.query("SELECT id FROM app_state WHERE id=1 FOR UPDATE");
    const [ids] = await db.query<RowDataPacket[]>(
      "SELECT COALESCE(MAX(id),0)+1 AS nextId FROM app_users",
    );
    const salt = randomBytes(16).toString("hex");
    await db.execute(
      "INSERT INTO app_users(id,username,name,password_hash,role,company_id,active) VALUES(?,?,?,?,'super_admin',NULL,TRUE)",
      [
        ids[0]!["nextId"],
        adminName,
        "Role test admin",
        `${salt}:${scryptSync(password, salt, 64).toString("hex")}`,
      ],
    );
    await db.commit();
  } catch (e) {
    await db.rollback();
    throw e;
  } finally {
    db.release();
  }
  const root = await login(adminName);
  assert.equal(root.status, 200);
  assert.equal(root.body.user.role, "super_admin");
  for (const id of [companyA, companyB])
    assert.equal(
      (
        await command(root.cookie, "default", "saveCompany", [
          { ...defaultCompany, id, code: id, name: id },
        ])
      ).status,
      200,
    );
  async function create(username: string, role: string, companyId: string, cookie = root.cookie) {
    createdUsers.push(username);
    const user = { username, name: username, email: "", role, companyId, active: true, password };
    const result = await request("/api/users", cookie, user);
    assert.equal(result.status, 200, JSON.stringify(result.body));
    return { ...user, id: result.body.id };
  }
  const adminA = await create(`${prefix}-admin-a`, "company_admin", companyA);
  const adminB = await create(`${prefix}-admin-b`, "company_admin", companyB);
  const a = await login(adminA.username);
  const b = await login(adminB.username);
  assert.equal(a.body.user.companyId, companyA);
  const staffA = await create(`${prefix}-staff-a`, "staff", companyA, a.cookie);
  const viewerA = await create(`${prefix}-viewer-a`, "viewer", companyA, a.cookie);
  const staffB = await create(`${prefix}-staff-b`, "staff", companyB, b.cookie);
  const scoped = await request("/api/database", a.cookie);
  assert.deepEqual(
    JSON.parse(scoped.body.data["neoteric-companies-v1"]).map((c: { id: string }) => c.id),
    [companyA],
  );
  assert.equal(
    Object.keys(scoped.body.data).some((k) => k.includes(companyB)),
    false,
  );
  const usersA = await request("/api/users", a.cookie);
  assert.equal(usersA.status, 200);
  assert.equal(
    usersA.body.users.every((u: { companyId: string }) => u.companyId === companyA),
    true,
  );
  assert.equal(JSON.stringify(usersA.body).includes("password_hash"), false);
  assert.equal(
    (await request("/api/users", a.cookie, { ...staffB, name: "Tampered" })).status,
    403,
  );
  assert.equal(
    (await request("/api/users", a.cookie, { ...staffA, role: "super_admin", companyId: null }))
      .status,
    403,
  );
  assert.equal(
    (
      await request("/api/users", a.cookie, {
        ...staffA,
        id: undefined,
        username: `${prefix}-forged`,
        companyId: companyB,
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await command(a.cookie, companyB, "saveCompany", [
        { ...defaultCompany, id: companyB, code: companyB, name: "Tampered" },
      ])
    ).status,
    403,
  );
  assert.equal(
    (
      await command(a.cookie, companyA, "saveCompany", [
        { ...defaultCompany, id: "forged-company", code: "FORGED", name: "Forged" },
      ])
    ).status,
    403,
  );
  const staff = await login(staffA.username);
  const viewer = await login(viewerA.username);
  assert.equal((await request("/api/users", staff.cookie)).status, 403);
  const customer = {
    id: "role-customer",
    code: "ROLE-CUS",
    name: "Role customer",
    contact: "",
    address: "",
    phone: "",
    email: "",
    limit: 1000,
    creditDays: 30,
    opening: 0,
    openingDueDate: "",
    status: "Active",
    reminders: false,
    notes: "",
  };
  assert.equal((await command(staff.cookie, companyA, "saveCustomer", [customer])).status, 200);
  assert.equal((await command(viewer.cookie, companyA, "saveCustomer", [customer])).status, 403);
  assert.equal(
    (
      await command(staff.cookie, companyA, "saveCompany", [
        { ...defaultCompany, id: companyA, code: companyA, name: "Forbidden" },
      ])
    ).status,
    403,
  );
  assert.equal(
    (await request("/api/users", a.cookie, { ...staffA, active: false, password: "" })).status,
    200,
  );
  assert.equal((await request("/api/database", staff.cookie)).status, 401);
  assert.equal((await login(staffA.username)).status, 401);
  const nextPassword = randomBytes(24).toString("hex");
  assert.equal(
    (await request("/api/users", a.cookie, { ...staffA, password: nextPassword })).status,
    200,
  );
  assert.equal((await login(staffA.username)).status, 401);
  assert.equal((await login(staffA.username, nextPassword)).status, 200);
  assert.equal(
    (await request("/api/users", a.cookie, { ...adminA, active: false, password: "" })).status,
    400,
  );
  assert.equal(
    (await request("/api/users", root.cookie, { ...adminA, companyId: companyB, password: "" }))
      .status,
    200,
  );
  assert.equal((await request("/api/database", a.cookie)).status, 401);
  const moved = await login(adminA.username);
  assert.deepEqual(
    JSON.parse(
      (await request("/api/database", moved.cookie)).body.data["neoteric-companies-v1"],
    ).map((c: { id: string }) => c.id),
    [companyB],
  );
  console.log(
    "PASS: Super Admin creates companies and users; Company Admin creates only own-company users; tenant-filtered reads; cross-tenant writes and role escalation denied; Staff/Viewer permissions; disable/password reset/company reassignment revoke sessions.",
  );
} finally {
  const db = await pool.getConnection();
  try {
    await db.beginTransaction();
    await db.query("SELECT id FROM app_state WHERE id=1 FOR UPDATE");
    for (const username of createdUsers) {
      await db.execute(
        "DELETE FROM app_sessions WHERE user_id=(SELECT id FROM app_users WHERE username=?)",
        [username],
      );
      await db.execute("DELETE FROM app_users WHERE username=?", [username]);
    }
    for (const id of [companyA, companyB]) {
      for (const table of [
        "payments",
        "invoice_items",
        "grn_items",
        "reminder_logs",
        "invoices",
        "grns",
        "items",
        "customers",
        "suppliers",
        "subcategories",
        "categories",
        "reference_values",
      ])
        await db.execute(`DELETE FROM ${table} WHERE company_id=?`, [id]);
      await db.execute("DELETE FROM companies WHERE id=?", [id]);
    }
    await db.query("UPDATE app_state SET revision=revision+1 WHERE id=1");
    await db.commit();
  } catch (e) {
    await db.rollback();
    throw e;
  } finally {
    db.release();
    await pool.end();
  }
}
