import { createMcpHandler } from "mcp-handler";
import { isAuthError, rpc } from "./db";
import { CORS_HEADERS, originOf } from "./http";
import { resourceMetadataUrl } from "./oauth";
import { registerAppleTools } from "./tools";

const INSTRUCTIONS = `Tools for the user's Apple Calendar, Reminders and Notes, executed on their Mac by a companion agent.
- Call apple_status first when you need the current date/time or time zone to resolve relative dates.
- Date-times without an offset are interpreted in the Mac's local time zone.
- Look up ids with the list/search tools before updating or deleting. Confirm destructive actions with the user.`;

/** 401 that points OAuth clients at our protected resource metadata (RFC 9728). */
function unauthorized(req: Request, error?: "invalid_token", description?: string) {
  const parts = [`resource_metadata="${resourceMetadataUrl(originOf(req))}"`];
  if (error) parts.push(`error="${error}"`);
  if (description) parts.push(`error_description="${description}"`);
  return Response.json(
    { error: error ?? "unauthorized", error_description: description ?? "Sign in required" },
    {
      status: 401,
      headers: {
        "www-authenticate": `Bearer ${parts.join(", ")}`,
        "access-control-expose-headers": "www-authenticate",
        ...CORS_HEADERS,
      },
    },
  );
}

/**
 * Serve MCP for one account. `token` is an OAuth access token (amoa_) or a
 * personal connector token (amcp_).
 */
export async function handleMcp(req: Request, token: string | undefined) {
  if (!token) return unauthorized(req);
  if (!/^am(oa|cp)_[0-9a-f]{48,64}$/.test(token)) {
    return unauthorized(req, "invalid_token", "Malformed token");
  }
  try {
    await rpc("account_status", { p_mcp_token: token });
  } catch (err) {
    if (isAuthError(err)) return unauthorized(req, "invalid_token", "Token is invalid or expired");
    throw err;
  }

  const handler = createMcpHandler((server) => registerAppleTools(server, token), {
    serverInfo: { name: "apple-mcp", version: "0.2.0" },
    instructions: INSTRUCTIONS,
  });
  const res = await handler(req);
  for (const [k, v] of Object.entries(CORS_HEADERS)) res.headers.set(k, v);
  return res;
}

export function bearer(req: Request) {
  const h = req.headers.get("authorization");
  return h?.toLowerCase().startsWith("bearer ") ? h.slice(7).trim() : undefined;
}
