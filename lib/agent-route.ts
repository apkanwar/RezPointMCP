import { RpcError, appError, isAuthError } from "@/lib/db";
import { json } from "@/lib/http";

// The Mac helper reaches the command queue only through these routes, with its
// agent token as a bearer token; the database itself is server-only.

/** Thrown by a handler for a malformed request (answered with 400). */
export class BadRequest extends Error {}

const MAX_BODY = 4 * 1024 * 1024; // under Vercel's 4.5 MB request limit

export async function withAgent(
  req: Request,
  handler: (token: string, body: Record<string, unknown>) => Promise<unknown>,
) {
  const token = /^Bearer\s+(amag_\S+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!token) return json({ error: "invalid_token" }, { status: 401 });

  const text = await req.text();
  if (text.length > MAX_BODY) return json({ error: "payload_too_large" }, { status: 413 });
  let body: unknown = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    return json({ error: "invalid_json" }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ error: "invalid_json" }, { status: 400 });
  }

  try {
    return json(await handler(token, body as Record<string, unknown>));
  } catch (err) {
    if (isAuthError(err)) return json({ error: "invalid_token" }, { status: 401 });
    if (err instanceof BadRequest || (err instanceof RpcError && err.code === "22P02")) {
      return json({ error: "invalid_request" }, { status: 400 });
    }
    const known = appError(err);
    if (known) return json({ error: known }, { status: 400 });
    console.error("agent route failed", err instanceof RpcError ? `${err.status} ${err.code}` : err);
    return json({ error: "server_error" }, { status: 500 });
  }
}
