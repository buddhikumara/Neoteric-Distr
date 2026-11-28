// Uses the existing application connection. Does not create users or replace records.
import { config } from "dotenv";
import mysql from "mysql2/promise";
import { readFile } from "node:fs/promises";
config({ path: ".env.local", quiet: true });
const apply = process.argv.includes("--apply");
const db = await mysql.createConnection({
  host: process.env.DB_HOST || "127.0.0.1",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  connectTimeout: 10000,
});
try {
  const [tables] = await db.query("SHOW TABLES");
  const names = new Set(tables.map((row) => Object.values(row)[0]));
  const required = [
    "app_state",
    "companies",
    "customers",
    "suppliers",
    "items",
    "invoices",
    "invoice_items",
    "grns",
    "grn_items",
    "payments",
    "app_users",
    "app_sessions",
    "categories",
    "subcategories",
    "reference_values",
    "reminder_logs",
  ];
  const missing = required.filter((name) => !names.has(name));
  if (missing.length)
    throw new Error(
      `Missing tables: ${missing.join(", ")}. Have the hosting administrator install database/schema.sql before this upgrade.`,
    );
  const sql = await readFile(new URL("../database/columns.sql", import.meta.url), "utf8");
  let pending = 0;
  for (const statement of sql
    .replace(/^--.*$/gm, "")
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean)) {
    const match = statement.match(/^ALTER TABLE (\w+) ADD COLUMN (\w+)/);
    if (!match) throw new Error("Unrecognized migration statement.");
    const [columns] = await db.execute(
      "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=?",
      [match[1], match[2]],
    );
    if (!columns.length) {
      pending++;
      if (apply) await db.query(statement);
      console.log(`${apply ? "Added" : "Missing"}: ${match[1]}.${match[2]}`);
    }
  }
  console.log(
    pending
      ? apply
        ? "Required columns added. Restart the application."
        : "Run with --apply to add missing columns after backing up the database."
      : "Required application columns are present.",
  );
  if (pending && !apply) process.exitCode = 1;
} catch (error) {
  // Avoid printing SQL or credentials.
  console.error(
    error.code
      ? `Database check failed (${error.code}). Check connection settings and database permissions.`
      : error.message,
  );
  process.exitCode = 1;
} finally {
  await db.end();
}
