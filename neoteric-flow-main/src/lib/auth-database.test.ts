import assert from "node:assert/strict";
import { test } from "node:test";
import type { Pool, PoolConnection } from "mysql2/promise";
import { authDatabaseOperation } from "./auth-database.ts";

function fixture() {
  const events: string[] = [];
  const connection = {
    release: () => events.push("release"),
    destroy: () => events.push("destroy"),
  } as unknown as PoolConnection;
  const pool = { getConnection: async () => connection } as Pick<Pool, "getConnection">;
  return { events, connection, pool };
}

test("successful queries release their connection", async () => {
  const { events, pool } = fixture();
  assert.equal(await authDatabaseOperation(pool, Date.now() + 1000, async () => 42), 42);
  assert.deepEqual(events, ["release"]);
});

test("failed queries release their connection", async () => {
  const { events, pool } = fixture();
  await assert.rejects(authDatabaseOperation(pool, Date.now() + 1000, async () => {
    throw new Error("query failed");
  }), /query failed/);
  assert.deepEqual(events, ["release"]);
});

test("stalled SQL destroys the active connection", async () => {
  const { events, pool } = fixture();
  await assert.rejects(authDatabaseOperation(pool, Date.now() + 30,
    () => new Promise(() => {})), { code: "AUTH_DB_TIMEOUT" });
  assert.deepEqual(events, ["destroy"]);
});

test("late pool acquisition is released without executing SQL", async () => {
  const { events, connection } = fixture();
  let deliver!: (value: PoolConnection) => void;
  const pool = { getConnection: () => new Promise<PoolConnection>((resolve) => {
    deliver = resolve;
  }) };
  await assert.rejects(authDatabaseOperation(pool, Date.now() + 30, async () => {
    events.push("query");
  }), { code: "AUTH_DB_TIMEOUT" });
  deliver(connection);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(events, ["release"]);
});
