export function allowedHost(request: Request) {
  const url = new URL(request.url);
  const configured = process.env["APP_ORIGIN"];
  if (configured) {
    try {
      const origin = new URL(configured);
      return origin.protocol === "https:" && url.origin === origin.origin;
    } catch {
      return false;
    }
  }
  return ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
}
