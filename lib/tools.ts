import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { type App, getCommand, getStatus, runOnMac } from "./queue";

const dateTime = z
  .string()
  .describe(
    "ISO 8601 date-time, e.g. 2026-10-02T15:30:00. Without an offset it is interpreted in the Mac's local time zone (see apple_status).",
  );
const dateOnlyOrTime = z
  .string()
  .describe("ISO 8601 date (2026-10-02) or date-time (2026-10-02T09:00:00), local to the Mac unless an offset is given.");

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

function text(value: unknown, isError = false): ToolResult {
  const body = typeof value === "string" ? value : JSON.stringify(value, null, 2);
  return { content: [{ type: "text", text: body }], ...(isError ? { isError } : {}) };
}

function dropUndefined(obj: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));
}

async function execute(token: string, app: App, action: string, params: Record<string, unknown>) {
  const cmd = await runOnMac(token, app, action, dropUndefined(params));
  switch (cmd.status) {
    case "succeeded":
      return text(cmd.result ?? { ok: true });
    case "failed":
    case "expired":
      return text(`The Mac agent reported an error: ${cmd.error ?? "unknown error"}`, true);
    default: {
      const status = await getStatus(token);
      const hint = status.agent_online
        ? "The Mac is online but the command is still running."
        : "The Mac agent appears to be offline (Mac asleep, logged out, or agent not installed). The command will run if it comes back within 10 minutes, otherwise it expires.";
      return text(
        `Command ${cmd.id} is queued (status: ${cmd.status}). ${hint} Use check_command with this id to get the result.`,
      );
    }
  }
}

const readOnly = { readOnlyHint: true, destructiveHint: false, openWorldHint: false } as const;
const write = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;
const destructive = { readOnlyHint: false, destructiveHint: true, openWorldHint: false } as const;

export function registerAppleTools(server: McpServer, token: string) {
  // ---------------------------------------------------------------- system
  server.registerTool(
    "apple_status",
    {
      title: "Apple connector status",
      description:
        "Check whether the user's Mac agent is online and get the Mac's time zone and current local time. Call this first when you need to resolve relative dates like 'tomorrow at 3pm'.",
      inputSchema: z.object({}),
      annotations: readOnly,
    },
    async () => {
      const s = await getStatus(token);
      const tz = typeof s.agent_info?.timeZone === "string" ? (s.agent_info.timeZone as string) : undefined;
      let localNow: string | undefined;
      if (tz) {
        try {
          localNow = new Intl.DateTimeFormat("en-CA", {
            timeZone: tz,
            dateStyle: "full",
            timeStyle: "long",
          }).format(new Date());
        } catch {
          // unknown zone name; omit
        }
      }
      return text({
        agent_online: s.agent_online,
        agent_last_seen: s.agent_last_seen,
        mac_time_zone: tz ?? null,
        mac_local_now: localNow ?? null,
        utc_now: new Date().toISOString(),
        agent: s.agent_info ?? null,
        pending_commands: s.pending_commands,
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
    async () => execute(token, "calendar", "list_calendars", {}),
  );

  server.registerTool(
    "calendar_list_events",
    {
      title: "List calendar events",
      description:
        "List Apple Calendar events that start within a time range. Keep ranges small (days to a few weeks) for speed. Recurring events are returned by their original occurrence only.",
      inputSchema: z.object({
        start: dateTime.describe("Range start (inclusive)."),
        end: dateTime.describe("Range end (exclusive)."),
        calendar: z.string().optional().describe("Only this calendar (by name)."),
        query: z.string().optional().describe("Case-insensitive text to match in the title, location or notes."),
        limit: z.number().int().min(1).max(200).optional(),
      }),
      annotations: readOnly,
    },
    async (args) => execute(token, "calendar", "list_events", args),
  );

  server.registerTool(
    "calendar_create_event",
    {
      title: "Create calendar event",
      description:
        "Create an event in Apple Calendar. If no calendar is given, the first writable calendar is used. Defaults to a 1 hour duration when end is omitted.",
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
    async (args) => execute(token, "calendar", "create_event", args),
  );

  server.registerTool(
    "calendar_update_event",
    {
      title: "Update calendar event",
      description: "Change fields of an existing event, found by the id returned from list/create.",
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
    async (args) => execute(token, "calendar", "update_event", args),
  );

  server.registerTool(
    "calendar_delete_event",
    {
      title: "Delete calendar event",
      description: "Delete an event from Apple Calendar. Confirm with the user before deleting.",
      inputSchema: z.object({
        id: z.string(),
        calendar: z.string().optional(),
      }),
      annotations: destructive,
    },
    async (args) => execute(token, "calendar", "delete_event", args),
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
    async () => execute(token, "reminders", "list_lists", {}),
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
    async (args) => execute(token, "reminders", "list_reminders", args),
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
    async (args) => execute(token, "reminders", "create_reminder", args),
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
    async (args) => execute(token, "reminders", "update_reminder", args),
  );

  server.registerTool(
    "reminders_delete",
    {
      title: "Delete reminder",
      description: "Delete a reminder. Prefer marking it complete unless the user asked to delete it.",
      inputSchema: z.object({ id: z.string() }),
      annotations: destructive,
    },
    async (args) => execute(token, "reminders", "delete_reminder", args),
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
    async () => execute(token, "notes", "list_folders", {}),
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
    async (args) => execute(token, "notes", "search_notes", args),
  );

  server.registerTool(
    "notes_get",
    {
      title: "Read note",
      description: "Get a note's full text by id.",
      inputSchema: z.object({ id: z.string() }),
      annotations: readOnly,
    },
    async (args) => execute(token, "notes", "get_note", args),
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
    async (args) => execute(token, "notes", "create_note", args),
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
    async (args) => execute(token, "notes", "update_note", args),
  );

  server.registerTool(
    "notes_delete",
    {
      title: "Delete note",
      description: "Delete a note (it moves to Recently Deleted). Confirm with the user first.",
      inputSchema: z.object({ id: z.string() }),
      annotations: destructive,
    },
    async (args) => execute(token, "notes", "delete_note", args),
  );
}
