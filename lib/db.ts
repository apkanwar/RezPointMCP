// Thin PostgREST RPC client. The database exposes only SECURITY DEFINER
// functions, executable by service_role alone: this app calls them with the
// Supabase secret key, which never leaves the server. Agent/MCP functions are
// also gated by bearer tokens; auth/OAuth ones also require SERVER_SECRET.

export class RpcError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
}

function config() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    throw new Error("SUPABASE_URL and SUPABASE_SECRET_KEY must be set");
  }
  return { url: url.replace(/\/$/, ""), key };
}

export async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { url, key } = config();
  const res = await fetch(`${url}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: key, "content-type": "application/json" },
    body: JSON.stringify(args),
    cache: "no-store",
  });
  const text = await res.text();
  const body = text ? JSON.parse(text) : null;
  if (!res.ok) {
    throw new RpcError(body?.message ?? `RPC ${fn} failed`, res.status, body?.code);
  }
  return body as T;
}

/** Call a server-only RPC (adds the server secret). */
export function srpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const secret = process.env.SERVER_SECRET;
  if (!secret) throw new Error("SERVER_SECRET must be set");
  return rpc<T>(fn, { p_secret: secret, ...args });
}

/** Token/session rejected by the database. */
export function isAuthError(err: unknown) {
  return err instanceof RpcError && err.code === "28000";
}

/** Application error raised with a known message (e.g. "invalid_grant"). */
export function appError(err: unknown): string | null {
  return err instanceof RpcError && err.code === "P0001" ? err.message : null;
}

