import { createHash, randomBytes, scrypt as scryptCallback } from "node:crypto";
import { promisify } from "node:util";
import type { RowDataPacket } from "mysql2/promise";
import { z } from "zod";
import { databasePool } from "./database.server.ts";
import { allowedHost } from "./hosting.server.ts";
import { mailConfigured, sendMail } from "./mail.server.ts";
const scrypt = promisify(scryptCallback);
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const generic =
  "If an active account matches, a reset link will be emailed. Check your inbox and spam folder.";

export async function handlePasswordReset(request: Request) {
  const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
  if (
    !allowedHost(request) ||
    request.headers.get("origin") !== new URL(request.url).origin ||
    request.headers.get("x-neoteric-request") !== "1"
  )
    return Response.json({ error: "Invalid request origin" }, { status: 403, headers });
  if (request.method !== "POST")
    return Response.json({ error: "Method not allowed" }, { status: 405, headers });
  try {
    const raw = await request.text();
    if (raw.length > 4096) throw new Error("Request too large");
    const input = JSON.parse(raw);
    if (input.action === "request") {
      const username = z.string().trim().min(3).max(100).parse(input.username);
      if (!mailConfigured())
        return Response.json(
          { error: "Password-reset email is not configured. Contact your administrator." },
          { status: 503, headers },
        );
      const origin = new URL(process.env["APP_ORIGIN"] || "");
      if (origin.protocol !== "https:") throw new Error("HTTPS origin required");
      const db = await databasePool().getConnection();
      let delivery: { email: string; token: string } | undefined;
      try {
        await db.beginTransaction();
        // Lock the account to serialize reset requests across application workers.
        const [users] = await db.execute<RowDataPacket[]>(
          "SELECT id,email,password_hash FROM app_users WHERE username=? AND active=TRUE FOR UPDATE",
          [username],
        );
        const user = users[0];
        if (user && z.string().email().safeParse(user["email"]).success) {
          const [recent] = await db.execute<RowDataPacket[]>(
            "SELECT token_hash FROM password_resets WHERE user_id=? AND created_at>DATE_SUB(UTC_TIMESTAMP(),INTERVAL 5 MINUTE) LIMIT 1",
            [user["id"]],
          );
          if (!recent.length) {
            const token = randomBytes(32).toString("hex");
            await db.execute("DELETE FROM password_resets WHERE user_id=?", [user["id"]]);
            await db.execute(
              "INSERT INTO password_resets(token_hash,user_id,password_fingerprint,expires_at) VALUES(?,?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 30 MINUTE))",
              [digest(token), user["id"], digest(user["password_hash"])],
            );
            delivery = { email: user["email"], token };
          }
        }
        await db.commit();
      } catch (error) {
        await db.rollback();
        throw error;
      } finally {
        db.release();
      }
      if (delivery) {
        try {
          await sendMail(
            delivery.email,
            "Reset your Neoteric password",
            `Use this link within 30 minutes to reset your password:\n\n${origin.origin}/#reset=${delivery.token}\n\nIf you did not request this, you can ignore this email.`,
          );
        } catch {
          console.error("[password-reset] Email delivery failed; verify SMTP configuration.");
        }
      }
      return Response.json({ message: generic }, { headers });
    }
    if (input.action !== "reset") throw new Error("Invalid action");
    const token = z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .parse(input.token);
    const password = z.string().min(12).max(128).parse(input.password);
    const db = await databasePool().getConnection();
    try {
      await db.beginTransaction();
      const [rows] = await db.execute<RowDataPacket[]>(
        "SELECT r.user_id,r.password_fingerprint,u.password_hash FROM password_resets r JOIN app_users u ON u.id=r.user_id WHERE r.token_hash=? AND r.expires_at>UTC_TIMESTAMP() AND u.active=TRUE FOR UPDATE",
        [digest(token)],
      );
      const reset = rows[0];
      if (!reset || reset["password_fingerprint"] !== digest(reset["password_hash"])) {
        await db.rollback();
        return Response.json(
          { error: "This reset link is invalid or expired. Request a new one." },
          { status: 400, headers },
        );
      }
      const salt = randomBytes(16).toString("hex");
      const hash = (await scrypt(password, salt, 64)) as Buffer;
      await db.execute("UPDATE app_users SET password_hash=? WHERE id=?", [
        `${salt}:${hash.toString("hex")}`,
        reset["user_id"],
      ]);
      await db.execute("DELETE FROM app_sessions WHERE user_id=?", [reset["user_id"]]);
      await db.execute("DELETE FROM password_resets WHERE user_id=?", [reset["user_id"]]);
      await db.commit();
      return Response.json(
        { message: "Password updated. Sign in with your new password." },
        { headers },
      );
    } catch (error) {
      await db.rollback();
      throw error;
    } finally {
      db.release();
    }
  } catch {
    return Response.json(
      {
        error:
          "Unable to process password reset. Check your entries or contact your administrator.",
      },
      { status: 400, headers },
    );
  }
}
