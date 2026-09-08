import { randomBytes, scrypt as scryptCallback } from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import type { RowDataPacket } from "mysql2/promise";
import { databasePool } from "./database.server.ts";
import { authenticatedUser } from "./auth.server.ts";
import { canManageUsers, type SessionUser } from "./permissions.ts";
const scrypt = promisify(scryptCallback);
const schema = z.object({
  id: z.number().int().positive().optional(),
  username: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_.@-]{3,100}$/),
  name: z.string().trim().min(1).max(100),
  email: z.union([z.literal(""), z.string().email().max(320)]),
  role: z.enum(["super_admin", "company_admin", "staff", "viewer"]),
  companyId: z.string().min(1).max(200).nullable(),
  active: z.boolean(),
  password: z.string().max(128).optional(),
});
const columns = "id,username,name,email,role,company_id AS companyId,active";
export async function handleUsersRequest(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  try {
    const actor = await authenticatedUser(request);
    if (!actor) return Response.json({ error: "Please sign in." }, { status: 401, headers });
    if (!canManageUsers(actor))
      return Response.json({ error: "Access denied." }, { status: 403, headers });
    if (request.method === "GET") {
      const [users] = await databasePool().execute<RowDataPacket[]>(
        `SELECT ${columns} FROM app_users${actor.role === "super_admin" ? "" : " WHERE company_id=? AND role<>'super_admin'"} ORDER BY username`,
        actor.role === "super_admin" ? [] : [actor.companyId],
      );
      return Response.json(
        { users: users.map((u) => ({ ...u, active: !!u["active"] })) },
        { headers },
      );
    }
    if (request.method !== "POST")
      return Response.json({ error: "Method not allowed" }, { status: 405, headers });
    if (
      request.headers.get("origin") !== new URL(request.url).origin ||
      request.headers.get("x-neoteric-request") !== "1"
    )
      return Response.json({ error: "Invalid request origin" }, { status: 403, headers });
    const raw = await request.text();
    if (raw.length > 10000)
      return Response.json({ error: "Request too large" }, { status: 413, headers });
    const input = schema.parse(JSON.parse(raw));
    if ((!input.id || input.password) && (!input.password || input.password.length < 12))
      throw new Error("Use a password with at least 12 characters.");
    const db = await databasePool().getConnection();
    try {
      await db.beginTransaction();
      await db.query("SELECT id FROM app_state WHERE id=1 FOR UPDATE");
      const [actors] = await db.execute<RowDataPacket[]>(
        "SELECT id,username,role,company_id AS companyId FROM app_users WHERE id=? AND active=TRUE",
        [actor.id],
      );
      const current = actors[0] as SessionUser | undefined;
      if (!current || !canManageUsers(current)) throw new Error("Access denied.");
      const [existing] = await db.execute<RowDataPacket[]>(
        "SELECT id,role,company_id,active FROM app_users WHERE id=?",
        [input.id ?? 0],
      );
      if (input.id && !existing[0]) throw new Error("User not found.");
      if (
        current.role !== "super_admin" &&
        (input.role === "super_admin" ||
          input.companyId !== current.companyId ||
          (existing[0] &&
            (existing[0]["company_id"] !== current.companyId ||
              existing[0]["role"] === "super_admin")))
      )
        throw new Error("Access denied: Company Admin can manage only users in their own company.");
      if (
        input.id === current.id &&
        (!input.active || input.role !== current.role || input.companyId !== current.companyId)
      )
        throw new Error("You cannot disable your own account or change your own role or company.");
      if (input.role === "super_admin") input.companyId = null;
      else {
        const [companies] = await db.execute<RowDataPacket[]>(
          "SELECT id FROM companies WHERE id=?",
          [input.companyId],
        );
        if (!companies.length) throw new Error("Select a registered company.");
      }
      if (
        existing[0]?.["role"] === "super_admin" &&
        existing[0]["active"] &&
        (!input.active || input.role !== "super_admin")
      ) {
        const [admins] = await db.query<RowDataPacket[]>(
          "SELECT COUNT(*) AS total FROM app_users WHERE role='super_admin' AND active=TRUE",
        );
        if (Number(admins[0]!["total"]) <= 1)
          throw new Error("Keep at least one active Super Admin.");
      }
      const [duplicates] = await db.execute<RowDataPacket[]>(
        "SELECT id FROM app_users WHERE username=? AND id<>?",
        [input.username, input.id ?? 0],
      );
      if (duplicates.length) throw new Error("This username is already in use.");
      let hash: string | undefined;
      if (input.password) {
        const salt = randomBytes(16).toString("hex");
        hash = `${salt}:${((await scrypt(input.password, salt, 64)) as Buffer).toString("hex")}`;
      }
      let id = input.id;
      if (!id) {
        const [ids] = await db.query<RowDataPacket[]>(
          "SELECT COALESCE(MAX(id),0)+1 AS nextId FROM app_users",
        );
        id = Number(ids[0]!["nextId"]);
        await db.execute(
          "INSERT INTO app_users(id,username,name,email,role,company_id,active,password_hash) VALUES(?,?,?,?,?,?,?,?)",
          [
            id,
            input.username,
            input.name,
            input.email,
            input.role,
            input.companyId,
            input.active,
            hash!,
          ],
        );
      } else {
        await db.execute(
          "UPDATE app_users SET username=?,name=?,email=?,role=?,company_id=?,active=? WHERE id=?",
          [input.username, input.name, input.email, input.role, input.companyId, input.active, id],
        );
        if (hash) await db.execute("UPDATE app_users SET password_hash=? WHERE id=?", [hash, id]);
        // Revoke sessions immediately after permission, identity or password changes.
        await db.execute("DELETE FROM app_sessions WHERE user_id=?", [id]);
      }
      await db.commit();
      return Response.json({ id }, { headers });
    } catch (e) {
      await db.rollback();
      throw e;
    } finally {
      db.release();
    }
  } catch (e) {
    const message =
      e instanceof z.ZodError
        ? "Check the user fields."
        : e instanceof Error
          ? e.message
          : "Unable to save user.";
    return Response.json(
      { error: message },
      { status: message.startsWith("Access denied") ? 403 : 400, headers },
    );
  }
}
