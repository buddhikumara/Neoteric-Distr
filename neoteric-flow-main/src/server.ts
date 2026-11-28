import "./lib/error-capture";
import { canonicalHostingRedirect, normalizeHostingRequest } from "./lib/hosting.server";
import { saveTrace } from "./lib/save-trace.server";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} â€” try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    const redirect = canonicalHostingRedirect(request);
    if (redirect) return redirect;
    request = normalizeHostingRequest(request);
    try {
      if (new URL(request.url).pathname === "/api/password-reset") {
        const { handlePasswordReset } = await import("./lib/password-reset.server");
        return await handlePasswordReset(request);
      }
      if (new URL(request.url).pathname === "/api/notifications") {
        const { handleNotifications } = await import("./lib/notifications.server");
        return await handleNotifications(request);
      }
      if (new URL(request.url).pathname === "/api/users") {
        const { handleUsersRequest } = await import("./lib/users.server.ts");
        return await handleUsersRequest(request);
      }
      if (new URL(request.url).pathname === "/api/auth") {
        const { handleAuthRequest } = await import("./lib/auth.server");
        return await handleAuthRequest(request);
      }
      if (new URL(request.url).pathname === "/api/database") {
        const trace = saveTrace(request.method === "POST");
        try {
          trace.mark("authenticate");
          const { authenticatedUser } = await import("./lib/auth.server");
          const user = await authenticatedUser(request);
          if (!user)
            return Response.json(
              { error: "Please sign in to continue." },
              { status: 401, headers: { "Cache-Control": "no-store" } },
            );
          const { handleDatabaseRequest } = await import("./lib/database.server");
          return await handleDatabaseRequest(request, user, trace.mark);
        } finally {
          trace.finish();
        }
      }
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      return await normalizeCatastrophicSsrResponse(response);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
