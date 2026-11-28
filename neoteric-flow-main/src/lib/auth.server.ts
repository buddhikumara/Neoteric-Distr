import { authDeadline } from "./auth-deadline.ts";
import { authDatabaseOperation } from "./auth-database.ts";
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
function authDatabase(deadline: number) {
  return {
    execute: <T extends RowDataPacket[] = RowDataPacket[]>(sql: string, values: string[] = []) =>
      authDatabaseOperation(databasePool(), deadline, (db) => db.query<T>(sql, values)),
    query: <T extends RowDataPacket[] = RowDataPacket[]>(sql: string) =>
      authDatabaseOperation(databasePool(), deadline, (db) => db.query<T>(sql)),
  };
}
export async function authenticatedUser(request: Request, deadline = Date.now() + 12000): Promise<SessionUser | null> {
  const value = token(request);
  if (!/^[a-f0-9]{64}$/.test(value)) return null;
  const [users] = await authDatabase(deadline).execute<RowDataPacket[]>(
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
  const trace = randomBytes(6).toString("hex");
  headers["X-Neoteric-Auth-Trace"] = trace;
  let stage = "entry";
  const started = Date.now();
  const deadline = started + 12000;
  const mark = (value: string) => {
    stage = value;
    console.warn(`[auth ${trace}] ${new Date().toISOString()} method=${request.method} pid=${process.pid} stage=${stage} elapsed=${Date.now() - started}ms`);
  };
  mark("entry");
  const watchdog = setInterval(() => {
    console.warn(`[auth ${trace}] still waiting: ${stage} ${Date.now() - started}ms`);
  }, 5000);
  watchdog.unref();
  try {
    const url = new URL(request.url);
    if (!allowedHost(request))
      return Response.json(
        { error: "Host is not configured for this installation" },
        { status: 403, headers },
      );
    if (request.method === "GET") {
      mark("check-accounts");
      const [rows] = await authDatabase(deadline).query<RowDataPacket[]>(
        "SELECT id FROM app_users LIMIT 1",
      );
      return Response.json(
        { configured: rows.length > 0, user: await authenticatedUser(request, deadline) },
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
    mark("read-body");
    const raw = await authDeadline(request.text(), deadline, "AUTH_BODY_TIMEOUT");
    mark("body-read");
    if (raw.length > 4096)
      return Response.json({ error: "Request too large" }, { status: 413, headers });
    const input = JSON.parse(raw);
    if (input.action === "logout") {
      await authDatabase(deadline).execute("DELETE FROM app_sessions WHERE token_hash=?", [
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
    if ((attempt?.count ?? 0) >= 5) {
      const retryAfter = Math.max(1, Math.ceil((attempt!.until - now) / 1000));
      headers["Retry-After"] = String(retryAfter);
      return Response.json(
        {
          error: `Too many failed sign-in attempts for this username. Try again in ${Math.ceil(retryAfter / 60)} minute(s). This temporary limit applies across devices.`,
          retryAfter,
        },
        { status: 429, headers },
      );
    }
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
      mark("lookup-user");
      const [users] = await authDatabase(deadline).execute<RowDataPacket[]>(
        "SELECT password_hash FROM app_users WHERE username=? AND active=TRUE",
        [username],
      );
      const storedHash = String(users[0]?.["password_hash"] || "");
      const validHash = /^[a-f0-9]{32}:[a-f0-9]{128}$/i.test(storedHash);
      const [salt, expected] = (
        validHash ? storedHash : `${"0".repeat(32)}:${"0".repeat(128)}`
      ).split(":");
      if (users.length && !validHash)
        console.error(
          `[auth ${trace}] invalid stored password format; reset this account password through user management`,
        );
      mark("verify-password");
      const actual = (await authDeadline(scrypt(password, salt!, 64), deadline, "AUTH_PASSWORD_TIMEOUT")) as Buffer;
      mark("password-verified");
      if (!users.length || !validHash || !timingSafeEqual(actual, Buffer.from(expected!, "hex"))) {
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
    mark("generate-session-token");
    const session = randomBytes(32).toString("hex");
    mark("cleanup-sessions");
    await authDatabase(deadline).execute(
      "DELETE FROM app_sessions WHERE expires_at<=UTC_TIMESTAMP() OR token_hash=?",
      [digest(token(request))],
    );
    mark("create-session");
    await authDatabase(deadline).execute(
      "INSERT INTO app_sessions(token_hash,user_id,expires_at) SELECT ?,id,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 8 HOUR) FROM app_users WHERE username=? AND active=TRUE",
      [digest(session), username],
    );
    mark("load-session");
    const user = await authenticatedUser(
      new Request(request.url, { headers: { cookie: `${cookieName}=${session}` } }),
      deadline,
    );
    if (!user) throw new Error("Session was not persisted");
    mark("session-ready");
    headers["Set-Cookie"] = cookie(request, session, 8 * 60 * 60);
    return Response.json({ user }, { headers });
  } catch (error) {
    const code =
      error && typeof error === "object" && "code" in error ? String(error.code) : "UNKNOWN";
    console.error(`[auth ${trace}] ${new Date().toISOString()} failed: ${stage} code=${code} elapsed=${Date.now() - started}ms`);
    return Response.json(
      {
        error: code === "AUTH_PASSWORD_TIMEOUT"
          ? "Password verification exceeded the sign-in deadline. Please try again and provide this reference to support."
          : code === "AUTH_BODY_TIMEOUT"
          ? "The sign-in request body did not arrive before the deadline. Please try again and provide this reference to support."
          : code === "AUTH_DB_TIMEOUT"
          ? `Sign-in database deadline exceeded during ${stage}. Please provide this reference to support.`
          : `Sign-in service unavailable during ${stage === "verify-password" ? "password verification" : ["cleanup-sessions", "create-session", "load-session"].includes(stage) ? "session creation" : "account lookup"}. Please try again.`,
      },
      { status: 503, headers },
    );
  } finally {
    clearInterval(watchdog);
    mark("finished");
  }
}
