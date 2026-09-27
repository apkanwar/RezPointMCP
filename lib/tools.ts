import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { type CalendarContext, ICloudAuthError, icloudCalendar } from "./icloud";
import { type App, getCommand, runOnMac } from "./queue";
import { formatInZone } from "./tz";

const dateTime = z
  .string()
  .describe(
    "ISO 8601 date-time, e.g. 2026-10-02T15:30:00. Without an offset it is interpreted in the user's time zone (see apple_status).",
  );
const dateOnlyOrTime = z
  .string()
  .describe("ISO 8601 date (2026-10-02) or date-time (2026-10-02T09:00:00), in the user's time zone unless an offset is given.");

/** Everything a tool call needs to know about the account, resolved once per request. */
export type ToolContext = {
  token: string;
  origin: string;
  icloud: CalendarContext["creds"] | null;
  icloudError: string | null;
  timeZone: string;
  timeZoneSource: "account" | "mac" | "default";
  agent: { configured: boolean; lastSeen: string | null; info: Record<string, unknown> | null };
};

const AGENT_ONLINE_MS = 2 * 60_000;
const agentOnline = (ctx: ToolContext) =>
  !!ctx.agent.lastSeen && Date.now() - Date.parse(ctx.agent.lastSeen) < AGENT_ONLINE_MS;

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

function text(value: unknown, isError = false): ToolResult {
  const body = typeof value === "string" ? value : JSON.stringify(value, null, 2);
  return { content: [{ type: "text", text: body }], ...(isError ? { isError } : {}) };
}

function dropUndefined<T extends Record<string, unknown>>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T;
}

/** Run on the user's Mac via the helper agent. */
async function onMac(ctx: ToolContext, app: App, action: string, params: Record<string, unknown>) {
  if (!ctx.agent.configured) {
    const what = app === "calendar" ? "Calendar" : app === "reminders" ? "Reminders" : "Notes";
    const how =
      app === "calendar"
        ? "Connect iCloud (works without a Mac) or install the Mac helper"
        : "Apple doesn't offer a web API for Reminders or Notes, so these need the free Mac helper";
    return text(`${what} isn't set up yet. ${how}: ${ctx.origin}/dashboard`, true);
  }
  const cmd = await runOnMac(ctx.token, app, action, dropUndefined(params));
  switch (cmd.status) {
    case "succeeded":
      return text(cmd.result ?? { ok: true });
    case "failed":
    case "expired":
      return text(`The Mac helper reported an error: ${cmd.error ?? "unknown error"}`, true);
    default: {
      const hint = agentOnline(ctx)
        ? "The Mac is online but the command is still running."
        : "The user's Mac appears to be offline (asleep, logged out, or helper not running). The command runs if it comes back within 10 minutes, otherwise it expires.";
      return text(`Command ${cmd.id} is queued (status: ${cmd.status}). ${hint} Use check_command with this id to get the result.`);
    }
  }
}

type CalendarAction = keyof typeof icloudCalendar;

/** Calendar goes straight to iCloud when connected, otherwise to the Mac helper. */
async function calendar(ctx: ToolContext, action: CalendarAction, params: Record<string, unknown>) {
  if (!ctx.icloud) {
    if (ctx.icloudError && !ctx.agent.configured) return text(ctx.icloudError, true);
    return onMac(ctx, "calendar", action, params);
  }
  try {
    const fn = icloudCalendar[action] as (c: CalendarContext, p: Record<string, unknown>) => Promise<unknown>;
    return text(await fn({ creds: ctx.icloud, timeZone: ctx.timeZone }, dropUndefined(params)));
  } catch (err) {
    if (err instanceof ICloudAuthError) {
      return text(
        `iCloud rejected the saved app-specific password (it may have been revoked). Ask the user to reconnect iCloud at ${ctx.origin}/dashboard.`,
        true,
      );
    }
    return text(`iCloud Calendar error: ${(err as Error).message}`, true);
  }
}

const readOnly = { readOnlyHint: true, destructiveHint: false, openWorldHint: false } as const;
const write = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;
const destructive = { readOnlyHint: false, destructiveHint: true, openWorldHint: false } as const;

export function registerAppleTools(server: McpServer, ctx: ToolContext) {
  const { token } = ctx;

  // ---------------------------------------------------------------- system
  server.registerTool(
    "apple_status",
    {
      title: "Apple connector status",
      description:
        "See which Apple apps are connected, the user's time zone and current local time. Call this first when you need to resolve relative dates like 'tomorrow at 3pm'.",
      inputSchema: z.object({}),
      annotations: readOnly,
    },
    async () => {
      const online = agentOnline(ctx);
      const macApps = ctx.agent.configured ? (online ? "available" : "Mac helper offline") : "needs the Mac helper";
      return text({
        calendar: ctx.icloud
          ? "available (iCloud, works from any device)"
          : ctx.agent.configured
            ? online
              ? "available (via Mac helper)"
              : "Mac helper offline"
            : "not connected",
        reminders: macApps,
        notes: macApps,
        time_zone: ctx.timeZone,
        time_zone_source: ctx.timeZoneSource,
        local_now: formatInZone(new Date(), ctx.timeZone),
        mac_helper: ctx.agent.configured
          ? { online, last_seen: ctx.agent.lastSeen, computer: ctx.agent.info?.computer ?? null }
          : null,
        setup_url: `${ctx.origin}/dashboard`,
      });
    },
  );

  server.registerTool(
    "check_command",
    {
      title: "Check queued command",
      description: "Get the status/result of a command that was queued while the Mac was busy or offline.",
      inputSchema: z.object({ command_id: z.string().uuid() }),
      annotations: readOnly,
    },
    async ({ command_id }) => {
      const cmd = await getCommand(token, command_id);
      if (!cmd) return text("No such command.", true);
      return text(cmd, cmd.status === "failed" || cmd.status === "expired");
    },
  );

  // -------------------------------------------------------------- calendar
  server.registerTool(
    "calendar_list_calendars",
    {
      title: "List calendars",
      description: "List the calendars in Apple Calendar, including whether each one is writable.",
      inputSchema: z.object({}),
      annotations: readOnly,
    },
    async () => calendar(ctx, "list_calendars", {}),
  );

  server.registerTool(
    "calendar_list_events",
    {
      title: "List calendar events",
      description:
        "List Apple Calendar events within a time range, with recurring events expanded. Keep ranges small (days to a few weeks) for speed.",
      inputSchema: z.object({
        start: dateTime.describe("Range start (inclusive)."),
        end: dateTime.describe("Range end (exclusive)."),
        calendar: z.string().optional().describe("Only this calendar (by name)."),
        query: z.string().optional().describe("Case-insensitive text to match in the title, location or notes."),
        limit: z.number().int().min(1).max(200).optional(),
      }),
      annotations: readOnly,
    },
    async (args) => calendar(ctx, "list_events", args),
  );

  server.registerTool(
    "calendar_create_event",
    {
      title: "Create calendar event",
      description:
        "Create an event in Apple Calendar. If no calendar is given, the main calendar is used. Defaults to 1 hour when end is omitted; a date without a time makes an all-day event (end is the inclusive last day).",
      inputSchema: z.object({
        title: z.string().min(1),
        start: dateTime,
        end: dateTime.optional(),
        all_day: z.boolean().optional(),
        calendar: z.string().optional().describe("Calendar name (see calendar_list_calendars)."),
        location: z.string().optional(),
        notes: z.string().optional(),
        url: z.string().optional(),
        alert_minutes_before: z
          .number()
          .int()
          .min(0)
          .optional()
          .describe("Add a notification this many minutes before the start."),
      }),
      annotations: write,
    },
    async (args) => calendar(ctx, "create_event", args),
  );

  server.registerTool(
    "calendar_update_event",
    {
      title: "Update calendar event",
      description:
        "Change fields of an existing event, found by the id returned from list/create. For a recurring event this changes the whole series.",
      inputSchema: z.object({
        id: z.string().describe("Event id (uid) from calendar_list_events."),
        calendar: z.string().optional().describe("Calendar the event is in, if known (faster lookup)."),
        title: z.string().optional(),
        start: dateTime.optional(),
        end: dateTime.optional(),
        all_day: z.boolean().optional(),
        location: z.string().optional(),
        notes: z.string().optional(),
        url: z.string().optional(),
      }),
      annotations: write,
    },
    async (args) => calendar(ctx, "update_event", args),
  );

  server.registerTool(
    "calendar_delete_event",
    {
      title: "Delete calendar event",
      description:
        "Delete an event from Apple Calendar (for a recurring event, the whole series). Confirm with the user before deleting.",
      inputSchema: z.object({
        id: z.string(),
        calendar: z.string().optional(),
      }),
      annotations: destructive,
    },
    async (args) => calendar(ctx, "delete_event", args),
  );

  // ------------------------------------------------------------- reminders
  server.registerTool(
    "reminders_list_lists",
    {
      title: "List reminder lists",
      description: "List the lists in Apple Reminders with their number of incomplete reminders.",
      inputSchema: z.object({}),
      annotations: readOnly,
    },
    async () => onMac(ctx, "reminders", "list_lists", {}),
  );

  server.registerTool(
    "reminders_list",
    {
      title: "List reminders",
      description: "List reminders, incomplete ones by default.",
      inputSchema: z.object({
        list: z.string().optional().describe("Only this list (by name)."),
        include_completed: z.boolean().optional(),
        due_before: dateOnlyOrTime.optional().describe("Only reminders due before this time."),
        query: z.string().optional().describe("Case-insensitive text to match in the title or notes."),
        limit: z.number().int().min(1).max(200).optional(),
      }),
      annotations: readOnly,
    },
    async (args) => onMac(ctx, "reminders", "list_reminders", args),
  );

  server.registerTool(
    "reminders_create",
    {
      title: "Create reminder",
      description: "Create a reminder in Apple Reminders. Uses the default list if none is given.",
      inputSchema: z.object({
        title: z.string().min(1),
        list: z.string().optional(),
        notes: z.string().optional(),
        due: dateOnlyOrTime.optional().describe("Due date. A date without a time creates an all-day reminder."),
        remind_at: dateTime.optional().describe("When to show the notification (defaults to due time if it has one)."),
        priority: z.enum(["none", "low", "medium", "high"]).optional(),
        flagged: z.boolean().optional(),
      }),
      annotations: write,
    },
    async (args) => onMac(ctx, "reminders", "create_reminder", args),
  );

  server.registerTool(
    "reminders_update",
    {
      title: "Update reminder",
      description: "Update a reminder: rename, change notes/due date/priority, mark complete or incomplete, or move to another list.",
      inputSchema: z.object({
        id: z.string().describe("Reminder id from reminders_list."),
        title: z.string().optional(),
        notes: z.string().optional(),
        due: dateOnlyOrTime.nullable().optional().describe("New due date, or null to clear it."),
        priority: z.enum(["none", "low", "medium", "high"]).optional(),
        flagged: z.boolean().optional(),
        completed: z.boolean().optional(),
        list: z.string().optional().describe("Move the reminder to this list."),
      }),
      annotations: write,
    },
    async (args) => onMac(ctx, "reminders", "update_reminder", args),
  );

  server.registerTool(
    "reminders_delete",
    {
      title: "Delete reminder",
      description: "Delete a reminder. Prefer marking it complete unless the user asked to delete it.",
      inputSchema: z.object({ id: z.string() }),
      annotations: destructive,
    },
    async (args) => onMac(ctx, "reminders", "delete_reminder", args),
  );

  // ----------------------------------------------------------------- notes
  server.registerTool(
    "notes_list_folders",
    {
      title: "List note folders",
      description: "List folders in Apple Notes (across accounts such as iCloud) with note counts.",
      inputSchema: z.object({}),
      annotations: readOnly,
    },
    async () => onMac(ctx, "notes", "list_folders", {}),
  );

  server.registerTool(
    "notes_search",
    {
      title: "Search notes",
      description:
        "Find notes by title (and optionally body text). With no query, returns the most recently modified notes.",
      inputSchema: z.object({
        query: z.string().optional(),
        search_body: z.boolean().optional().describe("Also match note body text (slower)."),
        folder: z.string().optional().describe("Only this folder (by name)."),
        limit: z.number().int().min(1).max(100).optional(),
      }),
      annotations: readOnly,
    },
    async (args) => onMac(ctx, "notes", "search_notes", args),
  );

  server.registerTool(
    "notes_get",
    {
      title: "Read note",
      description: "Get a note's full text by id.",
      inputSchema: z.object({ id: z.string() }),
      annotations: readOnly,
    },
    async (args) => onMac(ctx, "notes", "get_note", args),
  );

  server.registerTool(
    "notes_create",
    {
      title: "Create note",
      description:
        "Create a note in Apple Notes. The body is plain text; lines starting with '- ' become bullet points and '# ' headings.",
      inputSchema: z.object({
        title: z.string().min(1),
        body: z.string().optional(),
        folder: z.string().optional().describe("Folder name; defaults to the default Notes folder."),
      }),
      annotations: write,
    },
    async (args) => onMac(ctx, "notes", "create_note", args),
  );

  server.registerTool(
    "notes_update",
    {
      title: "Update note",
      description:
        "Update a note. Use append to add text to the end (safest); body replaces the entire content. Notes with attachments or rich formatting may lose formatting when replaced.",
      inputSchema: z.object({
        id: z.string(),
        title: z.string().optional(),
        body: z.string().optional().describe("Replace the whole body with this text."),
        append: z.string().optional().describe("Text to append to the end of the note."),
        folder: z.string().optional().describe("Move the note to this folder."),
      }),
      annotations: write,
    },
    async (args) => onMac(ctx, "notes", "update_note", args),
  );

  server.registerTool(
    "notes_delete",
    {
      title: "Delete note",
      description: "Delete a note (it moves to Recently Deleted). Confirm with the user first.",
      inputSchema: z.object({ id: z.string() }),
      annotations: destructive,
    },
    async (args) => onMac(ctx, "notes", "delete_note", args),
  );
}
