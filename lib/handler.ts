import { createMcpHandler } from "mcp-handler";
import { isAuthError, rpc } from "./db";
import { registerAppleTools } from "./tools";

const INSTRUCTIONS = `Tools for the user's Apple Calendar, Reminders and Notes, executed on their Mac by a companion agent.
- Call apple_status first when you need the current date/time or time zone to resolve relative dates.
- Date-times without an offset are interpreted in the Mac's local time zone.
- Look up ids with the list/search tools before updating or deleting. Confirm destructive actions with the user.`;

function unauthorized(message: string) {
  return Response.json({ error: message }, { status: 401 });
}

/** Serve MCP for one account, identified by its connector token. */
export async function handleMcp(req: Request, token: string | undefined) {
  if (!token || !token.startsWith("amcp_")) return unauthorized("Missing or malformed connector token");
  try {
    await rpc("account_status", { p_mcp_token: token });
  } catch (err) {
    if (isAuthError(err)) return unauthorized("Invalid connector token");
    throw err;
  }

  const handler = createMcpHandler((server) => registerAppleTools(server, token), {
    serverInfo: { name: "apple-mcp", version: "0.1.0" },
    instructions: INSTRUCTIONS,
  });
  return handler(req);
}

export function bearer(req: Request) {
  const h = req.headers.get("authorization");
  return h?.toLowerCase().startsWith("bearer ") ? h.slice(7).trim() : undefined;
}
