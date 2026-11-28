import mysql from "mysql2/promise";
import { config } from "dotenv";
import { readFile, writeFile, access } from "node:fs/promises";
import { randomBytes } from "node:crypto";
config({ path: ".env.local", quiet: true });
const database = process.env.DB_NAME || "neoteric_dms";
const user = process.env.DB_USER || "neoteric_app";
if (!/^[a-zA-Z0-9_]+$/.test(database) || !/^[a-zA-Z0-9_]+$/.test(user))
  throw new Error("Invalid database/user name");
const password = process.env.DB_PASSWORD || randomBytes(32).toString("hex");
const host = process.env.DB_HOST || "127.0.0.1";
const port = Number(process.env.DB_PORT || 3306);
const admin = await mysql.createConnection({
  host,
  port,
  user: process.env.DB_ADMIN_USER || "root",
  password: process.env.DB_ADMIN_PASSWORD || "",
});
try {
  await admin.query(
    `CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
  );
  await admin.query("CREATE USER IF NOT EXISTS ?@? IDENTIFIED BY ?", [user, "localhost", password]);
  if (!process.env.DB_PASSWORD)
    await admin.query("ALTER USER ?@? IDENTIFIED BY ?", [user, "localhost", password]);
  await admin.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON \`${database}\`.* TO ?@?`, [
    user,
    "localhost",
  ]);
  await admin.query(`USE \`${database}\``);
  const schema = await readFile(new URL("../database/schema.sql", import.meta.url), "utf8");
  for (const statement of schema
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean))
    await admin.query(statement);
  const columns = await readFile(new URL("../database/columns.sql", import.meta.url), "utf8");
  for (const statement of columns
    .replace(/^--.*$/gm, "")
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean)) {
    const match = statement.match(/^ALTER TABLE (\w+) ADD COLUMN (\w+)/);
    if (!match) throw new Error("Invalid column migration");
    const [existing] = await admin.execute(
      "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND TABLE_NAME=? AND COLUMN_NAME=?",
      [database, match[1], match[2]],
    );
    if (!existing.length) await admin.query(statement);
  }
  const resetSchema = await readFile(new URL("../database/email-reset.sql", import.meta.url), "utf8");
  await admin.query(resetSchema);
  let exists = true;
  try {
    await access(".env.local");
  } catch {
    exists = false;
  }
  if (!exists)
    await writeFile(
      ".env.local",
      `DB_HOST=${host}\nDB_PORT=${port}\nDB_NAME=${database}\nDB_USER=${user}\nDB_PASSWORD=${password}\n`,
      { mode: 0o600 },
    );
  const app = await mysql.createConnection({ host, port, user, password, database });
  const [tables] = await app.query("SHOW FULL TABLES");
  console.log(
    `Connected to ${database} on ${host}:${port}. Created/verified ${tables.length} tables and views. Credentials are in .env.local.`,
  );
  await app.end();
} finally {
  await admin.end();
}
