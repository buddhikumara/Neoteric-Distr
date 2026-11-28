import type { Pool, PoolConnection } from "mysql2/promise";

// Bound both pool acquisition and SQL execution. Release connections that arrive
// after the deadline; destroy active connections so timed-out work cannot continue.
export async function authDatabaseOperation<T>(
  pool: Pick<Pool, "getConnection">,
  deadline: number,
  operation: (connection: PoolConnection) => Promise<T>,
): Promise<T> {
  let connection: PoolConnection | undefined;
  let expired = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutError = () => Object.assign(new Error("Login database deadline exceeded"), {
    code: "AUTH_DB_TIMEOUT",
  });
  if (Date.now() >= deadline) throw timeoutError();
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      expired = true;
      connection?.destroy();
      reject(timeoutError());
    }, deadline - Date.now());
  });
  const work = (async () => {
    const acquired = await pool.getConnection();
    if (expired) {
      acquired.release();
      throw timeoutError();
    }
    connection = acquired;
    return operation(acquired);
  })();
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
    if (!expired) connection?.release();
  }
}
