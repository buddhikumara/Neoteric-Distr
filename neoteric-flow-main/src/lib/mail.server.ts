import nodemailer from "nodemailer";
import { z } from "zod";

export function mailConfigured() {
  return !!(
    process.env["SMTP_HOST"] &&
    process.env["SMTP_USER"] &&
    process.env["SMTP_PASSWORD"] &&
    process.env["SMTP_FROM"]
  );
}
export async function sendMail(to: string, subject: string, text: string) {
  if (!mailConfigured()) throw new Error("Email delivery is not configured.");
  const port = Number(process.env["SMTP_PORT"] || 465);
  if (![465, 587].includes(port)) throw new Error("SMTP_PORT must be 465 or 587.");
  const transport = nodemailer.createTransport({
    host: process.env["SMTP_HOST"],
    port,
    secure: port === 465,
    requireTLS: port === 587,
    auth: { user: process.env["SMTP_USER"], pass: process.env["SMTP_PASSWORD"] },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  try {
    const result = await transport.sendMail({
      from: z.string().email().parse(process.env["SMTP_FROM"]),
      to: z.string().email().parse(to),
      subject: subject.replace(/[\r\n]/g, " "),
      text,
    });
    if (!result.accepted.length) throw new Error("Email was not accepted by the mail server.");
  } finally {
    transport.close();
  }
}
