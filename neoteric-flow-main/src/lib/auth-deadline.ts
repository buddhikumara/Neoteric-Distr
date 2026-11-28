// Stop the request from advancing to session creation after a stalled step.
// The underlying operation may finish later; this does not cancel crypto work.
export async function authDeadline<T>(work: Promise<T>, deadline: number, code: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error("Sign-in step timed out"), { code })), Math.max(0, deadline - Date.now()));
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
