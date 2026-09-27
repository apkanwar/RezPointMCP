import { getPublicOrigin } from "mcp-handler";

/** Public origin of this deployment (PUBLIC_URL overrides request-derived). */
export function originOf(req: Request) {
  return (process.env.PUBLIC_URL ?? getPublicOrigin(req)).replace(/\/$/, "");
}

export function originFromHeaders(h: Headers) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/$/, "");
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export function clientIp(h: Headers) {
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}

/** Reject cross-site state-changing requests (defense in depth on top of SameSite cookies). */
export function isSameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin) return req.headers.get("sec-fetch-site") !== "cross-site";
  try {
    return new URL(origin).host === (req.headers.get("x-forwarded-host") ?? req.headers.get("host"));
  } catch {
    return false;
  }
}

export const CORS_HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "authorization, content-type, mcp-protocol-version",
  "access-control-max-age": "86400",
};

export function json(body: unknown, init: ResponseInit & { cors?: boolean } = {}) {
  const { cors, headers, ...rest } = init;
  return Response.json(body, {
    ...rest,
    headers: { "cache-control": "no-store", ...(cors ? CORS_HEADERS : {}), ...headers },
  });
}

export function preflight() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}
