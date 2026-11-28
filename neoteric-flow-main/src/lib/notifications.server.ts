import type { RowDataPacket } from "mysql2/promise";
import { databasePool } from "./database.server.ts";
import { authenticatedUser } from "./auth.server.ts";
import { allowedHost } from "./hosting.server.ts";
import { mailConfigured, sendMail } from "./mail.server.ts";
import { totals, money, type Invoice } from "./invoices.ts";
const decode = (data: unknown) => (typeof data === "string" ? JSON.parse(data) : data);

export async function emailInvoice(companyId: string, invoiceId: string, automatic = false) {
  const [rows] = await databasePool().execute<RowDataPacket[]>(
    "SELECT i.data,c.data AS company FROM invoices i JOIN companies c ON c.id=i.company_id WHERE i.company_id=? AND i.id=? AND i.status='Confirmed'",
    [companyId, invoiceId],
  );
  if (!rows[0]) throw new Error("Only confirmed invoices can be emailed.");
  const company = decode(rows[0]["company"]);
  if (automatic && !company.invoiceEmailEnabled) return false;
  const [lines] = await databasePool().execute<RowDataPacket[]>(
    "SELECT data FROM invoice_items WHERE company_id=? AND document_id=? ORDER BY position",
    [companyId, invoiceId],
  );
  const invoice = {
    ...decode(rows[0]["data"]),
    lines: lines.map((row) => decode(row["data"])),
  } as Invoice;
  const email = invoice.customerSnapshot?.email;
  if (!email)
    throw new Error(
      "This invoice has no customer email. Update the customer and revise the invoice first.",
    );
  await sendMail(
    email,
    `${company.name}: Invoice ${invoice.number}`,
    `Hello ${invoice.customerSnapshot?.name || "Customer"},\n\nYour invoice ${invoice.number} from ${company.name} is confirmed.\nDate: ${invoice.date}\nDue: ${invoice.dueDate}\n\n${invoice.lines.map((line) => `${line.productName || line.productId} — ${line.quantity} × ${money(line.price)}`).join("\n")}\n\nTotal: ${money(totals(invoice).total)}\nPaid: ${money(invoice.paid)}\nBalance: ${money(totals(invoice).balance)}\n\n${company.phone || ""}\n${company.email || ""}`,
  );
  return true;
}

export async function handleNotifications(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  try {
    if (!allowedHost(request))
      return Response.json({ error: "Invalid host" }, { status: 403, headers });
    const user = await authenticatedUser(request);
    if (!user) return Response.json({ error: "Please sign in." }, { status: 401, headers });
    if (request.method === "GET")
      return Response.json(
        { configured: mailConfigured(), from: process.env["SMTP_FROM"] || "info@neoterix.lk" },
        { headers },
      );
    if (
      request.method !== "POST" ||
      user.role === "viewer" ||
      request.headers.get("origin") !== new URL(request.url).origin ||
      request.headers.get("x-neoteric-request") !== "1"
    )
      return Response.json({ error: "Access denied" }, { status: 403, headers });
    const raw = await request.text();
    if (raw.length > 2048) throw new Error("Request too large");
    const input = JSON.parse(raw);
    if (
      typeof input.companyId !== "string" ||
      typeof input.invoiceId !== "string" ||
      input.companyId.length > 200 ||
      input.invoiceId.length > 200
    )
      throw new Error("Invalid invoice");
    if (user.role !== "super_admin" && user.companyId !== input.companyId)
      return Response.json({ error: "Access denied" }, { status: 403, headers });
    await emailInvoice(input.companyId, input.invoiceId);
    return Response.json({ message: "Invoice email accepted by the mail server." }, { headers });
  } catch {
    return Response.json(
      {
        error:
          "Invoice email could not be sent. Check the invoice's customer email and SMTP settings.",
      },
      { status: 400, headers },
    );
  }
}
