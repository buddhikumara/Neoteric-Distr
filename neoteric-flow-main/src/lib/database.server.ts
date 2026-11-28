import { allowedHost } from "./hosting.server.ts";
import { authorizeCommand, scopeSnapshot, type SessionUser } from "./permissions.ts";
import { AsyncLocalStorage } from "node:async_hooks";
import mysql, { type PoolConnection, type RowDataPacket } from "mysql2/promise";
import { config } from "dotenv";
import { z } from "zod";
import { configureStore, memoryStore } from "./storage.ts";
import { companySchema, defaultCompany, readCompanies, saveCompany } from "./company.ts";
import {
  catalogSchema,
  defaultCatalog,
  readCatalog,
  saveItem,
  saveSupplier,
  addReference,
  renameCategory,
  saveGoodsReceipt,
  recordGrnReturn,
  grnReturnInputSchema,
  itemSchema,
  supplierSchema,
  bulkItemPatchSchema,
  bulkUpdateItems,
  supplierPaymentSchema,
  recordSupplierPayment,
  receiptSchema,
} from "./catalog.ts";
import { customerSchema, seedCustomers, readCustomers, saveCustomer } from "./customers.ts";
import {
  paymentMethodSchema,
  stockInvoiceLines,
  recordSalesReturn,
  salesReturnInputSchema,
  invoiceSchema,
  cancelOrder,
  reviseInvoice,
  receiptEntrySchema,
  recordReceipt,
  changeCheque,
  readInvoices,
  saveInvoice,
  updateFinalized,
} from "./invoices.ts";
import { logSchema, readReminderLog, logReminder } from "./accounts.ts";

config({ path: ".env.local", quiet: true });
const context = new AsyncLocalStorage<Record<string, string>>();
configureStore(() => {
  const data = context.getStore();
  if (!data) throw new Error("Database operation requires a transaction.");
  return memoryStore(data);
});
let pool: mysql.Pool | undefined;
export function databasePool() {
  if (!process.env["DB_NAME"] || !process.env["DB_USER"] || !process.env["DB_PASSWORD"])
    throw new Error("Database is not configured. Run npm run db:setup.");
  return (pool ??= mysql.createPool({
    host: process.env["DB_HOST"] || "127.0.0.1",
    port: Number(process.env["DB_PORT"] || 3306),
    user: process.env["DB_USER"],
    password: process.env["DB_PASSWORD"],
    database: process.env["DB_NAME"],
    connectionLimit: 5,
    connectTimeout: 10000,
    queueLimit: 20,
    charset: "utf8mb4",
    decimalNumbers: true,
  }));
}
const key = (base: string, company: string) =>
  `neoteric-${base}-v1${company === "default" ? "" : `:${company}`}`;
const decode = (data: unknown) => (typeof data === "string" ? JSON.parse(data) : data);
async function rows(db: PoolConnection, table: string) {
  const [result] = await db.query<RowDataPacket[]>(`SELECT * FROM \`${table}\``);
  return result;
}
async function load(db: PoolConnection) {
  const companies = (await rows(db, "companies")).map((r) =>
    companySchema.parse(decode(r["data"])),
  );
  const data: Record<string, string> = {
    "neoteric-companies-v1": JSON.stringify(companies.length ? companies : [defaultCompany]),
  };
  if (!companies.length) {
    return context.run(data, () => {
      data[key("catalog", "default")] = JSON.stringify(defaultCatalog());
      data[key("customers", "default")] = JSON.stringify(readCustomers());
      data[key("invoices", "default")] = "[]";
      data[key("reminders", "default")] = "[]";
      return data;
    });
  }
  const tables: Record<string, RowDataPacket[]> = {};
  for (const table of [
    "categories",
    "subcategories",
    "reference_values",
    "suppliers",
    "customers",
    "items",
    "invoices",
    "invoice_items",
    "grns",
    "grn_items",
    "reminder_logs",
  ])
    tables[table] = await rows(db, table);
  for (const company of companies) {
    const select = (table: string) => tables[table]!.filter((r) => r["company_id"] === company.id);
    const documents = (table: string, lineTable: string) =>
      select(table).map((r) => ({
        ...decode(r["data"]),
        lines: select(lineTable)
          .filter((l) => l["document_id"] === r["id"])
          .sort((a, b) => a["position"] - b["position"])
          .map((l) => decode(l["data"])),
      }));
    const references = {
      ...defaultCatalog().references,
      categories: select("categories").map((r) => r["name"]),
      subcategories: select("subcategories").map((r) => ({
        category: r["category"],
        name: r["name"],
      })),
    };
    for (const kind of [
      "brands",
      "units",
      "warehouses",
      "countries",
      "currencies",
      "paymentTerms",
    ] as const)
      references[kind] = select("reference_values")
        .filter((r) => r["kind"] === kind)
        .map((r) => r["name"]);
    data[key("catalog", company.id)] = JSON.stringify(
      catalogSchema.parse({
        version: 1,
        references,
        items: select("items").map((r) => decode(r["data"])),
        suppliers: select("suppliers").map((r) => decode(r["data"])),
        receipts: documents("grns", "grn_items"),
      }),
    );
    data[key("customers", company.id)] = JSON.stringify(
      z.array(customerSchema).parse(select("customers").map((r) => decode(r["data"]))),
    );
    data[key("invoices", company.id)] = JSON.stringify(
      z.array(invoiceSchema).parse(documents("invoices", "invoice_items")),
    );
    data[key("reminders", company.id)] = JSON.stringify(
      z.array(logSchema).parse(select("reminder_logs").map((r) => decode(r["data"]))),
    );
  }
  return data;
}
async function upsert(
  db: PoolConnection,
  table: string,
  values: Record<string, string | number | null>,
) {
  const columns = Object.keys(values);
  const primary =
    table === "companies"
      ? ["id"]
      : table === "categories"
        ? ["company_id", "name"]
        : table === "subcategories"
          ? ["company_id", "category", "name"]
          : table === "reference_values"
            ? ["company_id", "kind", "name"]
            : table.endsWith("_items")
              ? ["company_id", "document_id", "position"]
              : ["company_id", "id"];
  const where = primary.map((c) => `\`${c}\`=?`).join(" AND ");
  const ids = primary.map((c) => values[c]!);
  const [existing] = await db.execute<RowDataPacket[]>(
    `SELECT 1 FROM \`${table}\` WHERE ${where}`,
    ids,
  );
  if (existing.length)
    await db.execute(
      `UPDATE \`${table}\` SET ${columns.map((c) => `\`${c}\`=?`).join(",")} WHERE ${where}`,
      [...Object.values(values), ...ids],
    );
  else
    await db.execute(
      `INSERT INTO \`${table}\` (${columns.map((c) => `\`${c}\``).join(",")}) VALUES (${columns.map(() => "?").join(",")})`,
      Object.values(values),
    );
}
async function persist(
  db: PoolConnection,
  data: Record<string, string>,
  before: Record<string, string> = {},
) {
  const previousCompanies = JSON.parse(before["neoteric-companies-v1"] || "[]") as { id: string }[];
  const indexes = new WeakMap<{ id: string }[], Map<string, string>>();
  const changed = (record: { id: string }, previous: { id: string }[]) => {
    let index = indexes.get(previous);
    if (!index) {
      index = new Map(previous.map((entry) => [entry.id, JSON.stringify(entry)]));
      indexes.set(previous, index);
    }
    return JSON.stringify(record) !== index.get(record.id);
  };
  await context.run(data, async () => {
    for (const company of readCompanies()) {
      const previousCompany = previousCompanies.find((entry) => entry.id === company.id);
      if (
        previousCompany &&
        JSON.stringify(company) === JSON.stringify(previousCompany) &&
        ["catalog", "customers", "invoices", "reminders"].every(
          (base) => data[key(base, company.id)] === before[key(base, company.id)],
        )
      )
        continue;
      data["neoteric-active-company-v1"] = company.id;
      if (changed(company, previousCompanies))
        await upsert(db, "companies", {
          id: company.id,
          code: company.code,
          name: company.name,
          data: JSON.stringify(company),
        });
      const catalog = readCatalog();
      const previousCatalog = before[key("catalog", company.id)]
        ? catalogSchema.parse(JSON.parse(before[key("catalog", company.id)]!))
        : undefined;
      const previousCustomers = JSON.parse(before[key("customers", company.id)] || "[]");
      const previousInvoices = JSON.parse(before[key("invoices", company.id)] || "[]");
      const previousLogs = JSON.parse(before[key("reminders", company.id)] || "[]");
      const referencesChanged =
        JSON.stringify(catalog.references) !== JSON.stringify(previousCatalog?.references);
      for (const records of [
        catalog.items,
        catalog.suppliers,
        catalog.receipts,
        readCustomers(),
        readInvoices(),
        readReminderLog(),
      ]) {
        const ids = records.map((r) => r.id);
        if (new Set(ids).size !== ids.length)
          throw new Error(
            "Duplicate record IDs found. Import cancelled; original browser records are unchanged.",
          );
      }
      if (referencesChanged) {
        for (const name of catalog.references.categories)
          await upsert(db, "categories", { company_id: company.id, name });
        await db.execute("DELETE FROM subcategories WHERE company_id=?", [company.id]);
        await db.execute("DELETE FROM reference_values WHERE company_id=?", [company.id]);
        for (const [kind, values] of Object.entries(catalog.references)) {
          if (kind === "categories") continue;
          if (kind === "subcategories") {
            for (const value of catalog.references.subcategories)
              await upsert(db, "subcategories", { company_id: company.id, ...value });
          } else
            for (const name of values)
              await upsert(db, "reference_values", {
                company_id: company.id,
                kind,
                name: String(name),
              });
        }
      }
      for (const [table, records] of [
        ["suppliers", catalog.suppliers],
        ["customers", readCustomers()],
      ] as const)
        for (const record of records) {
          if (
            !changed(
              record,
              table === "customers" ? previousCustomers : (previousCatalog?.suppliers ?? []),
            )
          )
            continue;
          await upsert(db, table, {
            company_id: company.id,
            id: record.id,
            code: record.code,
            name: record.name,
            data: JSON.stringify(record),
          });
        }
      for (const item of catalog.items) {
        if (!changed(item, previousCatalog?.items ?? [])) continue;
        await upsert(db, "items", {
          company_id: company.id,
          id: item.id,
          code: item.code,
          name: item.name,
          supplier_id: item.supplierId,
          category: item.category,
          barcode: item.barcode || null,
          sku: item.sku,
          stock: item.stock,
          cost: item.cost,
          price: item.price,
          data: JSON.stringify(item),
        });
      }
      // Remove renamed category rows only after all linked products point at the new name.
      const cats = catalog.references.categories;
      if (referencesChanged)
        await db.execute(
          `DELETE FROM categories WHERE company_id=?${cats.length ? ` AND name NOT IN (${cats.map(() => "?").join(",")})` : ""}`,
          [company.id, ...cats],
        );
      for (const [table, lineTable, documents] of [
        ["invoices", "invoice_items", readInvoices()],
        ["grns", "grn_items", catalog.receipts],
      ] as const) {
        for (const document of documents) {
          if (
            !changed(
              document,
              table === "invoices" ? previousInvoices : (previousCatalog?.receipts ?? []),
            )
          )
            continue;
          const { lines, ...header } = document;
          await upsert(db, table, {
            company_id: company.id,
            id: document.id,
            number: document.number,
            [table === "invoices" ? "customer_id" : "supplier_id"]:
              "customerId" in document ? document.customerId : document.supplierId,
            date: document.date,
            status: document.status,
            data: JSON.stringify(header),
          });
          await db.execute(`DELETE FROM ${lineTable} WHERE company_id=? AND document_id=?`, [
            company.id,
            document.id,
          ]);
          // Lines were deleted above: insert directly in bounded batches rather than
          // issuing an existence query and INSERT for every line over the hosting connection.
          const stockLines =
            table === "invoices"
              ? stockInvoiceLines(document as import("./invoices.ts").Invoice)
              : lines;
          for (let offset = 0; offset < lines.length; offset += 100) {
            const batch = lines.slice(offset, offset + 100);
            await db.execute(
              `INSERT INTO ${lineTable} (company_id,document_id,position,product_id,quantity,data) VALUES ${batch.map(() => "(?,?,?,?,?,?)").join(",")}`,
              batch.flatMap((line, index) => [
                company.id,
                document.id,
                offset + index,
                line.productId,
                stockLines[offset + index]!.quantity,
                JSON.stringify(line),
              ]),
            );
          }
        }
      }
      for (const log of readReminderLog()) {
        if (!changed(log, previousLogs)) continue;
        await upsert(db, "reminder_logs", {
          company_id: company.id,
          id: log.id,
          customer_id: log.customerId,
          data: JSON.stringify(log),
        });
      }
    }
  });
  delete data["neoteric-active-company-v1"];
}
const commands = {
  recordGrnReturn,
  recordSalesReturn,
  cancelOrder,
  bulkUpdateItems,
  recordReceipt,
  changeCheque,
  reviseInvoice,
  recordSupplierPayment,
  saveCompany,
  saveItem,
  saveSupplier,
  addReference,
  renameCategory,
  saveGoodsReceipt,
  saveCustomer,
  saveInvoice,
  updateFinalized,
  logReminder,
};
export type Commands = typeof commands;
const argumentsSchema = {
  recordGrnReturn: z.tuple([z.string().min(1).max(200), grnReturnInputSchema]),
  recordSalesReturn: z.tuple([z.string().min(1), salesReturnInputSchema]),
  cancelOrder: z.tuple([z.string().min(1).max(200), z.string().trim().min(1).max(500)]),
  bulkUpdateItems: z.tuple([z.array(bulkItemPatchSchema).min(1).max(1000)]),
  recordReceipt: z.tuple([z.string().min(1).max(200), receiptEntrySchema]),
  changeCheque: z.tuple([
    z.string().min(1).max(200),
    z.string().min(1).max(100),
    z.enum(["Cleared", "Returned"]),
  ]),
  reviseInvoice: z.tuple([invoiceSchema, z.number().finite().nonnegative().optional()]),
  recordSupplierPayment: z.tuple([z.string().min(1).max(200), supplierPaymentSchema]),
  saveCompany: z.tuple([companySchema]),
  saveItem: z.tuple([itemSchema]),
  saveSupplier: z.tuple([supplierSchema]),
  saveCustomer: z.tuple([customerSchema]),
  saveInvoice: z.tuple([invoiceSchema, z.boolean()]),
  saveGoodsReceipt: z.tuple([receiptSchema, z.boolean()]),
  addReference: z
    .tuple([
      z.enum([
        "categories",
        "subcategories",
        "brands",
        "units",
        "warehouses",
        "countries",
        "currencies",
        "paymentTerms",
      ]),
      z.string().max(200),
    ])
    .rest(z.string().max(200)),
  renameCategory: z
    .tuple([z.enum(["categories", "subcategories"]), z.string().max(200), z.string().max(200)])
    .rest(z.string().max(200)),
  updateFinalized: z.union([
    z.tuple([z.string().max(200), z.enum(["payment", "void"])]),
    z.tuple([z.string().max(200), z.enum(["payment", "void"]), z.number().finite().nonnegative()]),
    z.tuple([
      z.string().max(200),
      z.enum(["payment", "void"]),
      z.number().finite().nonnegative(),
      paymentMethodSchema,
    ]),
  ]),
  logReminder: z.tuple([
    z.string().max(200),
    z.object({
      to: z.string().email().max(320),
      subject: z.string().min(1).max(500),
      body: z.string().min(1).max(10000),
    }),
  ]),
};
const commandSchema = z.object({
  command: z.enum([
    "recordGrnReturn",
    "recordSalesReturn",
    "cancelOrder",
    "bulkUpdateItems",
    "recordReceipt",
    "changeCheque",
    "reviseInvoice",
    "recordSupplierPayment",
    "saveCompany",
    "saveItem",
    "saveSupplier",
    "addReference",
    "renameCategory",
    "saveGoodsReceipt",
    "saveCustomer",
    "saveInvoice",
    "updateFinalized",
    "logReminder",
    "importBrowser",
  ]),
  args: z.array(z.unknown()).max(4),
  companyId: z.string().min(1).max(200),
  revision: z.number().int().nonnegative(),
  responseMode: z.literal("changes").optional(),
});
export async function databaseOperation(
  input?: unknown,
  actor?: SessionUser,
  mark: (stage: string) => void = () => {},
) {
  const command = input === undefined ? null : commandSchema.parse(input);
  mark("database-connection");
  const db = await databasePool().getConnection();
  try {
    mark("begin-transaction");
    await db.beginTransaction();
    mark("acquire-record-lock");
    const [state] = await db.query<RowDataPacket[]>(
      "SELECT revision,browser_imported FROM app_state WHERE id=1 FOR UPDATE",
    );
    if (actor) {
      mark("authorize-user");
      const [users] = await db.execute<RowDataPacket[]>(
        "SELECT id,username,role,company_id FROM app_users WHERE id=? AND active=TRUE",
        [actor.id],
      );
      if (!users[0]) throw new Error("Access denied: account is inactive.");
      actor = {
        id: Number(users[0]["id"]),
        username: String(users[0]["username"]),
        role: users[0]["role"],
        companyId: users[0]["company_id"],
      };
      if (command) authorizeCommand(actor, command);
    }
    let revision = Number(state[0]!["revision"]);
    mark("load-records");
    const data = await load(db);
    const before = { ...data };
    const sameRevision = !command || command.revision === revision;
    if (command && !sameRevision) {
      // A new invoice cannot overwrite another device's document. Validate it
      // against the current locked stock/credit records and allocate its number there.
      const invoice =
        command.command === "saveInvoice" ? invoiceSchema.safeParse(command.args[0]) : null;
      const existing = JSON.parse(data[key("invoices", command.companyId)] || "[]") as {
        id: string;
      }[];
      if (
        command.revision > revision ||
        !invoice?.success ||
        existing.some((entry) => entry.id === invoice.data.id)
      )
        throw new Error("Records changed in another session. Reload the page before saving again.");
    }
    let result: unknown = null;
    if (command) {
      mark("validate-command");
      data["neoteric-active-company-v1"] = command.companyId;
      await context.run(data, async () => {
        if (!readCompanies().some((c) => c.id === command.companyId))
          throw new Error("Company not found.");
        if (command.command === "importBrowser") {
          if (state[0]!["browser_imported"])
            throw new Error("Browser records have already been imported.");
          const legacy = z.record(z.string()).parse(command.args[0]);
          const imported = z
            .array(companySchema)
            .min(1)
            .parse(JSON.parse(legacy["neoteric-companies-v1"] || JSON.stringify([defaultCompany])));
          for (const company of imported) {
            const id = crypto.randomUUID();
            const code = `IMP-${id.slice(0, 8)}`;
            saveCompany({ ...company, id, code, name: company.name });
            data[key("catalog", id)] = JSON.stringify(
              catalogSchema.parse(
                JSON.parse(
                  legacy[key("catalog", company.id)] ||
                    JSON.stringify(
                      company.id === "default"
                        ? defaultCatalog()
                        : { ...defaultCatalog(), items: [], suppliers: [], receipts: [] },
                    ),
                ),
              ),
            );
            data[key("customers", id)] = JSON.stringify(
              z
                .array(customerSchema)
                .parse(
                  JSON.parse(
                    legacy[key("customers", company.id)] ||
                      JSON.stringify(company.id === "default" ? seedCustomers : []),
                  ),
                ),
            );
            data[key("invoices", id)] = JSON.stringify(
              z.array(invoiceSchema).parse(JSON.parse(legacy[key("invoices", company.id)] || "[]")),
            );
            data[key("reminders", id)] = JSON.stringify(
              z.array(logSchema).parse(JSON.parse(legacy[key("reminders", company.id)] || "[]")),
            );
          }
          await db.execute("UPDATE app_state SET browser_imported=TRUE WHERE id=1");
        } else {
          // Every command executes the same domain validation against locked database records.
          const fn = commands[command.command] as unknown as (...args: unknown[]) => unknown;
          result = fn(...argumentsSchema[command.command].parse(command.args));
        }
      });
    }
    if (command || !(await rows(db, "companies")).length) {
      mark("persist-changes");
      await persist(db, data, (await rows(db, "companies")).length ? before : {});
      if (command?.command === "updateFinalized" && command.args[1] === "payment")
        await db.execute(
          "INSERT INTO payments(company_id,invoice_id,amount,method) VALUES(?,?,?,?)",
          [
            command.companyId,
            z.string().parse(command.args[0]),
            z.number().positive().parse(command.args[2]),
            command.args[3] ? paymentMethodSchema.parse(command.args[3]) : "Unspecified",
          ],
        );
      if (command?.command === "saveInvoice" && command.args[1] === true) {
        const invoice = invoiceSchema.parse(result);
        if (invoice.paid > 0)
          await db.execute(
            "INSERT INTO payments(company_id,invoice_id,amount,method) VALUES(?,?,?,?)",
            [command.companyId, invoice.id, invoice.paid, invoice.paymentMethod ?? "Unspecified"],
          );
      }
      if (command?.command === "recordReceipt" || command?.command === "changeCheque") {
        const entry = result as { invoiceId: string; amountDelta: number; method: string };
        if (entry.amountDelta)
          await db.execute(
            "INSERT INTO payments(company_id,invoice_id,amount,method) VALUES(?,?,?,?)",
            [command.companyId, entry.invoiceId, entry.amountDelta, entry.method],
          );
      }
      if (command?.command === "reviseInvoice" && Number(command.args[1]) > 0) {
        const invoice = invoiceSchema.parse(result);
        const refund = invoice.revisionRefunds!.at(-1)!;
        await db.execute(
          "INSERT INTO payments(company_id,invoice_id,amount,method) VALUES(?,?,?,?)",
          [command.companyId, invoice.id, -refund.amount, refund.method],
        );
      }
      if (command?.command === "recordSalesReturn") {
        const returned = result as ReturnType<typeof recordSalesReturn>;
        if (returned.refund > 0)
          await db.execute(
            "INSERT INTO payments(company_id,invoice_id,amount,method) VALUES(?,?,?,?)",
            [command.companyId, returned.invoiceId, -returned.refund, returned.refundMethod],
          );
      }
      revision++;
      await db.execute("UPDATE app_state SET revision=? WHERE id=1", [revision]);
    }
    delete data["neoteric-active-company-v1"];
    mark("commit");
    await db.commit();
    mark("committed");
    const visibleData = actor ? scopeSnapshot(data, actor) : data;
    return {
      data: visibleData,
      changes:
        command?.responseMode === "changes" && sameRevision
          ? Object.fromEntries(
              Object.entries(visibleData).filter(([name, value]) => before[name] !== value),
            )
          : undefined,
      revision,
      result,
      browserImported: !!state[0]!["browser_imported"] || command?.command === "importBrowser",
    };
  } catch (error) {
    mark("rollback");
    await db.rollback();
    throw error;
  } finally {
    db.release();
  }
}
export async function handleDatabaseRequest(
  request: Request,
  actor?: SessionUser,
  mark: (stage: string) => void = () => {},
) {
  const headers = { "Cache-Control": "no-store", "Content-Type": "application/json" };
  try {
    if (!allowedHost(request))
      return Response.json(
        { error: "Host is not configured for this installation." },
        { status: 403, headers },
      );
    if (!["GET", "POST"].includes(request.method))
      return Response.json({ error: "Method not allowed" }, { status: 405, headers });
    if (request.method === "POST") {
      const origin = request.headers.get("origin");
      if (
        origin !== new URL(request.url).origin ||
        request.headers.get("x-neoteric-request") !== "1"
      )
        return Response.json({ error: "Invalid request origin" }, { status: 403, headers });
      if (!request.headers.get("content-type")?.includes("application/json"))
        return Response.json({ error: "JSON required" }, { status: 415, headers });
      mark("read-request-body");
      const body = await request.text();
      mark("request-body-read");
      if (body.length > 20_000_000)
        return Response.json({ error: "Request too large" }, { status: 413, headers });
      const command = JSON.parse(body);
      const result = await databaseOperation(command, actor, mark);
      let emailNotice: string | undefined;
      const savedCompany = (
        JSON.parse(result.data["neoteric-companies-v1"] || "[]") as {
          id: string;
          invoiceEmailEnabled?: boolean;
        }[]
      ).find((company) => company.id === command.companyId);
      if (
        command.command === "saveInvoice" &&
        command.args?.[1] === true &&
        savedCompany?.invoiceEmailEnabled === true
      ) {
        mark("invoice-email");
        try {
          const { emailInvoice } = await import("./notifications.server.ts");
          if (await emailInvoice(command.companyId, invoiceSchema.parse(result.result).id, true))
            emailNotice = "Invoice email accepted by the mail server.";
        } catch {
          emailNotice =
            "Invoice saved, but email could not be sent. Check SMTP settings and the customer email, then use Email invoice to retry.";
        }
      }
      mark("encode-response");
      const { changes, ...state } = result;
      const response = Response.json(
        { ...state, data: changes ?? state.data, partial: changes !== undefined, emailNotice },
        { headers },
      );
      mark("response-ready");
      return response;
    }
    return Response.json(await databaseOperation(undefined, actor), { headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Database request failed";
    const sqlError = error && typeof error === "object" && "sql" in error;
    const code = sqlError && "code" in error ? String(error.code) : "SQL_ERROR";
    if (sqlError) console.error("Database request failed:", code);
    return Response.json(
      {
        error: sqlError ? databaseSaveError(code) : message,
      },
      {
        status: message.startsWith("Access denied")
          ? 403
          : message.includes("another session")
            ? 409
            : 400,
        headers,
      },
    );
  }
}

export function databaseSaveError(code: string) {
  const advice: Record<string, string> = {
    ER_BAD_FIELD_ERROR:
      "The hosted database is missing a required column. Run the packaged database upgrade and restart the app.",
    ER_NO_SUCH_TABLE:
      "The hosted database is missing a required table. Run the packaged database upgrade and restart the app.",
    ER_DUP_ENTRY:
      "A document number or unique record already exists. Reload records before trying again.",
    ER_NO_REFERENCED_ROW_2:
      "A linked customer, supplier or item is missing in the hosted database. Reload and select the record again.",
    ER_LOCK_WAIT_TIMEOUT:
      "The database is busy with another transaction. Wait briefly, reload records and retry.",
    ER_LOCK_DEADLOCK: "Another transaction interrupted this save. Reload records and retry.",
    ER_DATA_TOO_LONG:
      "A field exceeds the hosted database column size. Run the packaged schema check.",
  };
  return `Database save failed (${/^[A-Z0-9_]+$/.test(code) ? code : "SQL_ERROR"}). No changes were committed. ${advice[code] ?? "Check the server log and run the packaged schema check."}`;
}
