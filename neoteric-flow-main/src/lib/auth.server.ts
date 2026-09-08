import { allowedHost } from "./hosting.server.ts";
import type { SessionUser } from "./permissions.ts";
import { randomBytes, scrypt as scryptCallback, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
import type { RowDataPacket } from "mysql2/promise";
import { databasePool } from "./database.server.ts";
const scrypt = promisify(scryptCallback);
const cookieName = "neoteric_session";
const digest = (token: string) => createHash("sha256").update(token).digest("hex");
function token(request: Request) {
  return (
    request.headers
      .get("cookie")
      ?.split(";")
      .map((v) => v.trim())
      .find((v) => v.startsWith(`${cookieName}=`))
      ?.slice(cookieName.length + 1) || ""
  );
}
function cookie(request: Request, value: string, age: number) {
  return `${cookieName}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${new URL(request.url).protocol === "https:" ? "; Secure" : ""}`;
}
export async function authenticatedUser(request: Request): Promise<SessionUser | null> {
  const value = token(request);
  if (!/^[a-f0-9]{64}$/.test(value)) return null;
  const [users] = await databasePool().execute<RowDataPacket[]>(
    "SELECT u.id,u.username,u.role,u.company_id FROM app_sessions s JOIN app_users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>UTC_TIMESTAMP() AND u.active=TRUE",
    [digest(value)],
  );
  return users[0]
    ? {
        id: Number(users[0]["id"]),
        username: String(users[0]["username"]),
        role: users[0]["role"],
        companyId: users[0]["company_id"],
      }
    : null;
}
const attempts = new Map<string, { count: number; until: number }>();
export async function handleAuthRequest(request: Request) {
  const headers: Record<string, string> = { "Cache-Control": "no-store" };
  try {
    const url = new URL(request.url);
    if (!allowedHost(request))
      return Response.json(
        { error: "Host is not configured for this installation" },
        { status: 403, headers },
      );
    if (request.method === "GET") {
      const [rows] = await databasePool().query<RowDataPacket[]>(
        "SELECT id FROM app_users LIMIT 1",
      );
      return Response.json(
        { configured: rows.length > 0, user: await authenticatedUser(request) },
        { headers },
      );
    }
    if (request.method !== "POST")
      return Response.json({ error: "Method not allowed" }, { status: 405, headers });
    if (
      request.headers.get("origin") !== url.origin ||
      request.headers.get("x-neoteric-request") !== "1"
    )
      return Response.json({ error: "Invalid request origin" }, { status: 403, headers });
    const raw = await request.text();
    if (raw.length > 4096)
      return Response.json({ error: "Request too large" }, { status: 413, headers });
    const input = JSON.parse(raw);
    if (input.action === "logout") {
      await databasePool().execute("DELETE FROM app_sessions WHERE token_hash=?", [
        digest(token(request)),
      ]);
      headers["Set-Cookie"] = cookie(request, "", 0);
      return Response.json({ ok: true }, { headers });
    }
    if (!["login", "setup"].includes(input.action))
      return Response.json({ error: "Invalid action" }, { status: 400, headers });
    const username = typeof input.username === "string" ? input.username.trim() : "";
    const password = typeof input.password === "string" ? input.password : "";
    if (!/^[a-zA-Z0-9_.@-]{3,100}$/.test(username) || !password || password.length > 128)
      return Response.json(
        { error: "Enter a valid username and password." },
        { status: 400, headers },
      );
    const attemptKey = username.toLowerCase();
    const now = Date.now();
    for (const [key, value] of attempts) if (value.until < now) attempts.delete(key);
    const attempt = attempts.get(attemptKey);
    if ((attempt?.count ?? 0) >= 5)
      return Response.json(
        { error: "Too many attempts. Try again in 15 minutes." },
        { status: 429, headers },
      );
    if (input.action === "setup") {
      if (password.length < 12)
        return Response.json(
          { error: "Choose a password with at least 12 characters." },
          { status: 400, headers },
        );
      const salt = randomBytes(16).toString("hex");
      const hash = (await scrypt(password, salt, 64)) as Buffer;
      const db = await databasePool().getConnection();
      try {
        await db.beginTransaction();
        await db.query("SELECT id FROM app_state WHERE id=1 FOR UPDATE");
        const [existing] = await db.query<RowDataPacket[]>("SELECT id FROM app_users LIMIT 1");
        if (existing.length) {
          await db.rollback();
          return Response.json(
            { error: "Administrator already exists. Sign in instead." },
            { status: 409, headers },
          );
        }
        await db.execute("INSERT INTO app_users(id,username,password_hash) VALUES(1,?,?)", [
          username,
          `${salt}:${hash.toString("hex")}`,
        ]);
        await db.commit();
      } catch (e) {
        await db.rollback();
        throw e;
      } finally {
        db.release();
      }
    } else {
      const [users] = await databasePool().execute<RowDataPacket[]>(
        "SELECT password_hash FROM app_users WHERE username=? AND active=TRUE",
        [username],
      );
      const [salt, expected] = String(
        users[0]?.["password_hash"] || `${"0".repeat(32)}:${"0".repeat(128)}`,
      ).split(":");
      const actual = (await scrypt(password, salt!, 64)) as Buffer;
      if (!users.length || !timingSafeEqual(actual, Buffer.from(expected!, "hex"))) {
        attempts.set(attemptKey, {
          count: (attempt?.count ?? 0) + 1,
          until: attempt?.until ?? now + 900000,
        });
        return Response.json(
          { error: "Incorrect username or password." },
          { status: 401, headers },
        );
      }
    }
    attempts.delete(attemptKey);
    const session = randomBytes(32).toString("hex");
    await databasePool().execute(
      "DELETE FROM app_sessions WHERE expires_at<=UTC_TIMESTAMP() OR token_hash=?",
      [digest(token(request))],
    );
    await databasePool().execute(
      "INSERT INTO app_sessions(token_hash,user_id,expires_at) SELECT ?,id,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 8 HOUR) FROM app_users WHERE username=? AND active=TRUE",
      [digest(session), username],
    );
    headers["Set-Cookie"] = cookie(request, session, 8 * 60 * 60);
    return Response.json(
      {
        user: await authenticatedUser(
          new Request(request.url, { headers: { cookie: `${cookieName}=${session}` } }),
        ),
      },
      { headers },
    );
  } catch {
    return Response.json(
      { error: "Sign-in service unavailable. Please try again." },
      { status: 503, headers },
    );
  }
}
