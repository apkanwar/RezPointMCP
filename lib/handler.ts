import type { Implementation } from "@modelcontextprotocol/server";
import { createMcpHandler } from "mcp-handler";
import { decrypt } from "./crypto";
import { isAuthError, srpc } from "./db";
import { CORS_HEADERS, originOf } from "./http";
import { resourceMetadataUrl } from "./oauth";
import { SITE_NAME } from "./site";
import { type ToolContext, registerAppleTools } from "./tools";
import { isValidTimeZone } from "./tz";

const INSTRUCTIONS = `Tools for the user's Apple Calendar, Reminders, Notes and Contacts.
- Call apple_status first to see what's connected and to get the current date/time and time zone for relative dates.
- Date-times without an offset are interpreted in the user's time zone.
- Calendar works through iCloud from any device; Reminders and Notes need the user's Mac helper.
- When the Mac is offline, changes are queued and applied when it comes back. Queued changes can be listed (queue_list), edited (queue_update) and cancelled (queue_cancel). When the user wants to change something that is still queued, edit the queued change instead of adding another one.
- To invite people to an event, pass attendees (emails or contact names) to calendar_create_event/calendar_update_event; use contacts_search when a name is ambiguous. Invitations need iCloud Calendar.
- Use calendar_find_free_time to suggest times instead of scanning events yourself.
- For anything that recurs ("every Monday", "on the 1st of each month", "weekdays at 9"), pass repeat to calendar_create_event or reminders_create instead of creating separate items. Repeating reminders need a due date.
- In Notes, lines starting with "- [ ] " make a real checklist. Use it when the user wants a checklist or something to tick off; use "- " bullets for other lists.
- activity_recent lists recent changes; undo_change reverses an iCloud Calendar change (Pro).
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
  let row: McpContextRow | undefined;
  try {
    [row] = await srpc<McpContextRow[]>("mcp_context", { p_mcp_token: token });
  } catch (err) {
    if (isAuthError(err)) return unauthorized(req, "invalid_token", "Token is invalid or expired");
    throw err;
  }
  if (!row) return unauthorized(req, "invalid_token", "Token is invalid or expired");
  const origin = originOf(req);
  const ctx = toolContext(row, token, origin);

  // The icons are what clients show next to the connector's name. mcp-handler's
  // types leave them out, but it passes serverInfo to the SDK unchanged.
  const serverInfo: Implementation = {
    name: "rezpointmcp",
    title: SITE_NAME,
    version: "0.6.1",
    websiteUrl: origin,
    icons: [
      { src: `${origin}/icon.png`, mimeType: "image/png", sizes: ["512x512"] },
      { src: `${origin}/mcp-icon.png`, mimeType: "image/png", sizes: ["128x128"] },
    ],
  };
  const handler = createMcpHandler((server) => registerAppleTools(server, ctx), {
    serverInfo,
    instructions: INSTRUCTIONS,
    // The tool list never changes, so there's nothing to notify about. A
    // subscriptions/listen stream would only be held open until Vercel kills the
    // function at maxDuration (logged as a timeout), then the client reconnects.
    capabilities: { tools: { listChanged: false } },
    maxSubscriptions: 0,
  });
  const label = await requestLabel(req);
  const started = Date.now();
  const res = await handler(req);
  if (label) console.log(`mcp ${label} ${res.status} ${Date.now() - started}ms`);
  for (const [k, v] of Object.entries(CORS_HEADERS)) res.headers.set(k, v);
  return res;
}

/** "tools/call calendar_list_events" for a JSON-RPC POST (method and tool name only, never arguments). */
async function requestLabel(req: Request) {
  if (req.method !== "POST" || !(req.headers.get("content-type") ?? "").includes("application/json")) return null;
  try {
    const body = (await req.clone().json()) as { method?: unknown; params?: { name?: unknown } } | unknown[];
    if (Array.isArray(body)) return "batch";
    const method = typeof body?.method === "string" ? body.method : "response";
    const tool = method === "tools/call" && typeof body.params?.name === "string" ? ` ${body.params.name}` : "";
    return `${method}${tool}`;
  } catch {
    return null;
  }
}

type McpContextRow = {
  account_id: string;
  icloud_apple_id: string | null;
  icloud_secret: string | null;
  time_zone: string | null;
  agent_configured: boolean;
  agent_last_seen: string | null;
  agent_info: Record<string, unknown> | null;
  plan: string;
};

function toolContext(row: McpContextRow, token: string, origin: string): ToolContext {
  let icloud: ToolContext["icloud"] = null;
  let icloudError: string | null = null;
  if (row.icloud_apple_id && row.icloud_secret) {
    try {
      icloud = { appleId: row.icloud_apple_id, password: decrypt(row.icloud_secret) };
    } catch {
      icloudError = `The saved iCloud connection can't be read anymore. Ask the user to reconnect iCloud at ${origin}/dashboard.`;
    }
  }
  const macTz = typeof row.agent_info?.timeZone === "string" ? row.agent_info.timeZone : null;
  const [timeZone, timeZoneSource] =
    row.time_zone && isValidTimeZone(row.time_zone)
      ? [row.time_zone, "account" as const]
      : macTz && isValidTimeZone(macTz)
        ? [macTz, "mac" as const]
        : ["UTC", "default" as const];
  return {
    token,
    origin,
    plan: row.plan === "pro" ? "pro" : "free",
    icloud,
    icloudError,
    timeZone,
    timeZoneSource,
    agent: { configured: row.agent_configured, lastSeen: row.agent_last_seen, info: row.agent_info },
  };
}

export function bearer(req: Request) {
  const h = req.headers.get("authorization");
  return h?.toLowerCase().startsWith("bearer ") ? h.slice(7).trim() : undefined;
}
