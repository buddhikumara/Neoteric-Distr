import assert from "node:assert/strict";
import { test } from "node:test";
import { authDeadline } from "./auth-deadline.ts";

test("completed authentication work returns its result", async () => {
  assert.equal(await authDeadline(Promise.resolve(42), Date.now() + 1000, "TEST_TIMEOUT"), 42);
});
test("authentication errors are preserved", async () => {
  const error = new Error("crypto unavailable");
  await assert.rejects(authDeadline(Promise.reject(error), Date.now() + 1000, "TEST_TIMEOUT"), error);
});
test("late password work cannot continue to session creation", async () => {
  let finish!: (value: boolean) => void;
  let created = false;
  const work = new Promise<boolean>((resolve) => { finish = resolve; });
  const login = async () => {
    await authDeadline(work, Date.now() + 20, "AUTH_PASSWORD_TIMEOUT");
    created = true;
  };
  await assert.rejects(login(), { code: "AUTH_PASSWORD_TIMEOUT" });
  finish(true);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(created, false);
});
