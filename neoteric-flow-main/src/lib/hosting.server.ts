export function allowedHost(request: Request) {
  const url = new URL(request.url);
  const configured = process.env["APP_ORIGIN"];
  let allowed = false;
  let configuredOrigin = "unset";
  if (configured) {
    try {
      const origin = new URL(configured);
      configuredOrigin = origin.origin;
      allowed = origin.protocol === "https:" && url.origin === origin.origin;
    } catch {
      configuredOrigin = "invalid";
    }
  } else {
    allowed = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  }
  if (!allowed && url.pathname === "/api/auth") {
    // Log only routing metadata; never credentials, cookies, query strings or bodies.
    const header = (name: string) => request.headers.get(name)?.slice(0, 250) ?? null;
    console.warn(
      "[hosting-check-v1] " +
        JSON.stringify({
          requestOrigin: url.origin,
          configuredOrigin,
          proxyEnabled: process.env["CPANEL_HTTPS_PROXY"] === "1",
          hostHeader: header("host"),
          forwardedHost: header("x-forwarded-host"),
          forwardedProto: header("x-forwarded-proto"),
        }),
    );
  }
  return allowed;
}
export function canonicalHostingRedirect(request: Request): Response | undefined {
  if (process.env["CPANEL_HTTPS_PROXY"] !== "1" || !["GET", "HEAD"].includes(request.method))
    return;
  try {
    const canonical = new URL(process.env["APP_ORIGIN"] || "");
    const incoming = new URL(request.url);
    const alias = canonical.hostname.startsWith("www.")
      ? canonical.hostname.slice(4)
      : `www.${canonical.hostname}`;
    if (
      canonical.protocol !== "https:" ||
      incoming.hostname !== alias ||
      incoming.port !== canonical.port
    )
      return;
    incoming.protocol = canonical.protocol;
    incoming.host = canonical.host;
    return Response.redirect(incoming.href, 308);
  } catch {
    return;
  }
}
// cPanel terminates TLS before Passenger. Only normalize the configured host;
// forwarded headers never select a trusted origin.
export function normalizeHostingRequest(request: Request): Request {
  if (process.env["CPANEL_HTTPS_PROXY"] !== "1") return request;
  try {
    const origin = new URL(process.env["APP_ORIGIN"] || "");
    const url = new URL(request.url);
    if (origin.protocol !== "https:" || url.protocol !== "http:" || url.host !== origin.host)
      return request;
    url.protocol = "https:";
    return new Request(url, request);
  } catch {
    return request;
  }
}
