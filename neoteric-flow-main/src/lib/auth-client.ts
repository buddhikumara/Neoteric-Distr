import type { SessionUser } from "./permissions";

export async function authRequest(
  input?: Record<string, string>,
  phase = input ? "sign-in submission" : "session check",
): Promise<{ configured?: boolean; user?: SessionUser | null; ok?: boolean }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch("/api/auth", {
      method: input ? "POST" : "GET",
      cache: "no-store",
      credentials: "same-origin",
      signal: controller.signal,
      ...(input
        ? {
            headers: { "Content-Type": "application/json", "X-Neoteric-Request": "1" },
            body: JSON.stringify(input),
          }
        : {}),
    });
    const trace = response.headers.get("x-neoteric-auth-trace");
    const reference = trace && /^[a-f0-9]{12}$/.test(trace) ? ` Reference: ${trace}.` : "";
    let data;
    try {
      data = await response.json();
    } catch {
      throw new Error(
        `Sign-in server returned an unexpected response (HTTP ${response.status}).${reference} Refresh the page and try again.`,
      );
    }
    if (!response.ok) {
      const error = new Error(
        `${data.error || `Sign-in request failed (HTTP ${response.status}).`}${reference}`,
      );
      Object.assign(error, {
        status: response.status,
        retryAfter:
          response.status === 429
            ? Math.min(
                900,
                Math.max(1, Number(response.headers.get("retry-after") || data.retryAfter) || 900),
              )
            : undefined,
      });
      throw error;
    }
    return data;
  } catch (error) {
    if (controller.signal.aborted)
      throw new Error(
        `The server did not complete ${phase} within 30 seconds. Refresh the page to check your session before trying again.`,
      );
    if (error instanceof TypeError)
      throw new Error(
        "Unable to reach the sign-in server. Check your connection and reload this page.",
      );
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export async function signIn(input: Record<string, string>) {
  const login = await authRequest(input);
  if (!login.user)
    throw new Error("The server could not create your sign-in session. Please try again.");
  const verified = await authRequest(undefined, "verification after sign-in");
  if (!verified.user || verified.user.id !== login.user.id)
    throw new Error(
      "Your browser did not retain the sign-in session. Allow cookies for this website and open it directly in your browser, then sign in again.",
    );
  return verified.user;
}

// Some mobile/private browser environments do not expose BroadcastChannel.
export function authChannel() {
  try {
    return typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("neoteric-auth");
  } catch {
    return null;
  }
}
