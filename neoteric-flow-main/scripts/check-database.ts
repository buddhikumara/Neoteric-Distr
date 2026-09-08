import { databaseOperation, databasePool } from "../src/lib/database.server.ts";
try {
  const state = await databaseOperation();
  const [version] = await databasePool().query(
    "SELECT VERSION() AS version, DATABASE() AS database_name",
  );
  const [tables] = await databasePool().query("SHOW FULL TABLES");
  const [stock] = await databasePool().query(
    "SELECT company_id,code,available FROM stock_balances ORDER BY company_id,code",
  );
  console.log({ connection: version, revision: state.revision, tables, stock });
} finally {
  await databasePool().end();
}
