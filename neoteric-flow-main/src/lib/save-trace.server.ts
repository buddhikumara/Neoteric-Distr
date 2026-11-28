import { randomBytes } from "node:crypto";
export function saveTrace(enabled: boolean) {
  const id = randomBytes(6).toString("hex");
  const started = Date.now();
  let stage = "request-received";
  const log = (state: string) => {
    if (enabled) console.warn(`[save-trace ${id}] ${state} ${Date.now() - started}ms`);
  };
  log(stage);
  const timer = enabled ? setInterval(() => log(`waiting:${stage}`), 10000) : undefined;
  timer?.unref();
  return {
    mark(value: string) {
      stage = value;
      log(stage);
    },
    finish() {
      if (timer) clearInterval(timer);
      log("request-finished");
    },
  };
}
