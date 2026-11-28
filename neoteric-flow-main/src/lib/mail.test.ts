import { test } from "node:test";
import assert from "node:assert/strict";
import nodemailer from "nodemailer";
import { sendMail } from "./mail.server.ts";

test("SMTP uses TLS, bounded timeouts and the configured sender without external delivery", async () => {
  const old = { ...process.env };
  const create = nodemailer.createTransport;
  let options: Record<string, unknown> = {};
  let message: Record<string, unknown> = {};
  let closed = false;
  nodemailer.createTransport = ((value: unknown) => {
    options = value as Record<string, unknown>;
    return {
      sendMail: async (value: unknown) => {
        message = value as Record<string, unknown>;
        return { accepted: ["test@example.invalid"] };
      },
      close: () => {
        closed = true;
      },
    };
  }) as typeof nodemailer.createTransport;
  try {
    Object.assign(process.env, {
      SMTP_HOST: "smtp.example.invalid",
      SMTP_PORT: "587",
      SMTP_USER: "info@neoterix.lk",
      SMTP_PASSWORD: "test-only",
      SMTP_FROM: "info@neoterix.lk",
    });
    await sendMail("test@example.invalid", "Invoice\r\nsubject", "Test invoice");
    assert.equal(options["requireTLS"], true);
    assert.equal(options["secure"], false);
    assert.equal(options["socketTimeout"], 20000);
    assert.equal(message["from"], "info@neoterix.lk");
    assert.equal(message["to"], "test@example.invalid");
    assert.equal(String(message["subject"]).includes("\n"), false);
    assert.equal(closed, true);
    process.env["SMTP_PORT"] = "465";
    await sendMail("test@example.invalid", "Test", "Test");
    assert.equal(options["secure"], true);
    delete process.env["SMTP_PASSWORD"];
    await assert.rejects(sendMail("test@example.invalid", "Test", "Test"), /not configured/);
  } finally {
    nodemailer.createTransport = create;
    for (const key of ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD", "SMTP_FROM"]) {
      if (old[key] === undefined) delete process.env[key];
      else process.env[key] = old[key];
    }
  }
});
