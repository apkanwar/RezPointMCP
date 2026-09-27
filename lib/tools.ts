import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { type MacApp, isRead, schemaFor, schemas, summarize } from "./actions";
import { type CalendarContext, ICloudAuthError, icloudCalendar } from "./icloud";
import { type QueuedCommand, cancelQueued, getCommand, listQueue, runOnMac, updateQueued } from "./queue";
import { formatInZone } from "./tz";

/** Everything a tool call needs to know about the account, resolved once per request. */
export type ToolContext = {
  token: string;
  origin: string;
  plan: "free" | "pro";
  icloud: CalendarContext["creds"] | null;
  icloudError: string | null;
  timeZone: string;
  timeZoneSource: "account" | "mac" | "default";
  agent: { configured: boolean; lastSeen: string | null; info: Record<string, unknown> | null };
};

const AGENT_ONLINE_MS = 2 * 60_000;
const agentOnline = (ctx: ToolContext) =>
  !!ctx.agent.lastSeen && Date.now() - Date.parse(ctx.agent.lastSeen) < AGENT_ONLINE_MS;

const QUEUE_POLICY = {
  free: "Changes wait up to 24 hours for the Mac (Free plan).",
  pro: "Changes wait until the Mac is back, however long that takes (Pro plan).",
};

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

function text(value: unknown, isError = false): ToolResult {
  const body = typeof value === "string" ? value : JSON.stringify(value, null, 2);
  return { content: [{ type: "text", text: body }], ...(isError ? { isError } : {}) };
}

function dropUndefined<T extends Record<string, unknown>>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T;
}

function describeQueued(ctx: ToolContext, c: QueuedCommand) {
  return {
    queue_id: c.id,
    summary: summarize(c.app, c.action, c.params),
    app: c.app,
    action: c.action,
    params: c.params,
    queued_at: formatInZone(new Date(c.created_at), ctx.timeZone),
    edited_at: c.updated_at ? formatInZone(new Date(c.updated_at), ctx.timeZone) : null,
    expires_at: c.expires_at ? formatInZone(new Date(c.expires_at), ctx.timeZone) : "never",
  };
}

async function queueView(ctx: ToolContext) {
  const items = await listQueue(ctx.token);
  return items.map((c) => describeQueued(ctx, c));
}

const EDIT_HINT =
  "These haven't reached the user's Apple apps yet. To change one, use queue_update with its queue_id instead of queuing another change for the same item; use queue_cancel to drop it.";

/** Run on the user's Mac via the helper agent. */
async function onMac(ctx: ToolContext, app: MacApp, action: string, params: Record<string, unknown>) {
  const what = app === "calendar" ? "Calendar" : app === "reminders" ? "Reminders" : "Notes";
  if (!ctx.agent.configured) {
    const how =
      app === "calendar"
        ? "Connect iCloud (works without a Mac) or install the Mac helper"
        : "Apple doesn't offer a web API for Reminders or Notes, so these need the free Mac helper";
    return text(`${what} isn't set up yet. ${how}: ${ctx.origin}/dashboard`, true);
  }

  const online = agentOnline(ctx);
  const read = isRead(app, action);

  // A lookup can't be answered while the Mac is away; show what's waiting instead.
  if (read && !online) {
    return text({
      mac_online: false,
      last_seen: ctx.agent.lastSeen ? formatInZone(new Date(ctx.agent.lastSeen), ctx.timeZone) : null,
      message: `The user's Mac is offline, so current ${what} can't be read right now.`,
      queued_changes: await queueView(ctx),
      queue_policy: QUEUE_POLICY[ctx.plan],
      hint: EDIT_HINT,
    });
  }

  const cmd = await runOnMac(ctx.token, app, action, dropUndefined(params), { isRead: read, wait: online });
  switch (cmd.status) {
    case "succeeded":
      return text("result" in cmd && cmd.result != null ? cmd.result : { ok: true });
    case "failed":
    case "expired":
    case "cancelled":
      return text(`The Mac helper reported an error: ${("error" in cmd && cmd.error) || cmd.status}`, true);
    default:
      if (read) {
        return text(`The Mac is taking a while to answer. Check again with check_command (command_id ${cmd.id}).`);
      }
      return text({
        status: "queued",
        queue_id: cmd.id,
        message: online
          ? "The Mac is online and working on it; it should apply in a moment."
          : `The user's Mac is offline. This change will apply automatically when it's back. ${QUEUE_POLICY[ctx.plan]}`,
        expires_at: cmd.expires_at ? formatInZone(new Date(cmd.expires_at), ctx.timeZone) : "never",
        queued_changes: await queueView(ctx),
        hint: EDIT_HINT,
      });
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
        "See which Apple apps are connected, whether the Mac helper is online, how many changes are queued, and the user's time zone and current local time. Call this first when you need to resolve relative dates like 'tomorrow at 3pm'.",
      inputSchema: z.object({}),
      annotations: readOnly,
    },
    async () => {
      const online = agentOnline(ctx);
      const macApps = ctx.agent.configured ? (online ? "available" : "Mac offline; changes are queued") : "needs the Mac helper";
      const queued = ctx.agent.configured ? await listQueue(token) : [];
      return text({
        calendar: ctx.icloud
          ? "available (iCloud, works from any device)"
          : ctx.agent.configured
            ? online
              ? "available (via Mac helper)"
              : "Mac offline; changes are queued"
            : "not connected",
        reminders: macApps,
        notes: macApps,
        time_zone: ctx.timeZone,
        time_zone_source: ctx.timeZoneSource,
        local_now: formatInZone(new Date(), ctx.timeZone),
        plan: ctx.plan,
        queue_policy: QUEUE_POLICY[ctx.plan],
        queued_changes: queued.length,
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

  // ------------------------------------------------------------------ queue
  server.registerTool(
    "queue_list",
    {
      title: "List queued changes",
      description:
        "List Reminders/Notes/Calendar changes waiting for the user's Mac to come online. Show these to the user alongside their items so they can edit or cancel them.",
      inputSchema: z.object({}),
      annotations: readOnly,
    },
    async () => {
      const items = await queueView(ctx);
      return text({
        mac_online: agentOnline(ctx),
        queue_policy: QUEUE_POLICY[ctx.plan],
        count: items.length,
        queued_changes: items,
        hint: items.length ? EDIT_HINT : undefined,
      });
    },
  );

  server.registerTool(
    "queue_update",
    {
      title: "Edit a queued change",
      description:
        "Edit a change that is still waiting for the Mac, e.g. move a queued reminder from 6am to 7am or rename a queued note. Use this instead of queuing a second change for the same item. `set` holds the fields to change (same fields as the original tool); `remove` lists optional fields to drop.",
      inputSchema: z.object({
        queue_id: z.string().uuid().describe("queue_id from queue_list or a queued response."),
        set: z.record(z.string(), z.unknown()).optional().describe('Fields to change, e.g. {"due": "2026-10-02T07:00:00"}.'),
        remove: z.array(z.string()).optional().describe("Optional fields to remove from the queued change."),
      }),
      annotations: write,
    },
    async ({ queue_id, set, remove }) => {
      const current = (await listQueue(token)).find((c) => c.id === queue_id);
      if (!current) {
        const cmd = await getCommand(token, queue_id);
        return text(
          cmd
            ? `That change is no longer waiting (status: ${cmd.status}), so it can't be edited. If it already ran, change the item itself instead.`
            : "No queued change with that id.",
          true,
        );
      }
      const schema = schemaFor(current.app, current.action);
      if (!schema) return text("This kind of queued change can't be edited; cancel it and queue a new one.", true);

      const merged: Record<string, unknown> = { ...current.params, ...(set ?? {}) };
      for (const key of remove ?? []) delete merged[key];
      if (current.params.id !== undefined && merged.id !== current.params.id) {
        return text("A queued change can't be retargeted to a different item; cancel it and queue a new one.", true);
      }
      const parsed = schema.safeParse(merged);
      if (!parsed.success) {
        return text(`Those changes aren't valid: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`, true);
      }

      const updated = await updateQueued(token, queue_id, dropUndefined(parsed.data as Record<string, unknown>));
      if (!updated) return text("The Mac picked this change up just now, so it can no longer be edited. Change the item itself instead.", true);
      return text({ updated: describeQueued(ctx, updated) });
    },
  );

  server.registerTool(
    "queue_cancel",
    {
      title: "Cancel a queued change",
      description: "Cancel a change that is still waiting for the Mac. Changes that already ran can't be cancelled.",
      inputSchema: z.object({ queue_id: z.string().uuid() }),
      annotations: destructive,
    },
    async ({ queue_id }) => {
      const current = (await listQueue(token)).find((c) => c.id === queue_id);
      const ok = await cancelQueued(token, queue_id);
      if (!ok) return text("That change is no longer waiting, so it can't be cancelled.", true);
      return text({ cancelled: current ? summarize(current.app, current.action, current.params) : queue_id });
    },
  );

  // -------------------------------------------------------------- calendar
  server.registerTool(
    "calendar_list_calendars",
    {
      title: "List calendars",
      description: "List the calendars in Apple Calendar.",
      inputSchema: schemas.calendar.list_calendars,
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
      inputSchema: schemas.calendar.list_events,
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
      inputSchema: schemas.calendar.create_event,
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
      inputSchema: schemas.calendar.update_event,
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
      inputSchema: schemas.calendar.delete_event,
      annotations: destructive,
    },
    async (args) => calendar(ctx, "delete_event", args),
  );

  // ------------------------------------------------------------- reminders
  const queueNote = " If the Mac is offline, results include queued changes that can be edited with queue_update.";

  server.registerTool(
    "reminders_list_lists",
    {
      title: "List reminder lists",
      description: "List the lists in Apple Reminders with their number of incomplete reminders.",
      inputSchema: schemas.reminders.list_lists,
      annotations: readOnly,
    },
    async () => onMac(ctx, "reminders", "list_lists", {}),
  );

  server.registerTool(
    "reminders_list",
    {
      title: "List reminders",
      description: `List reminders, incomplete ones by default.${queueNote}`,
      inputSchema: schemas.reminders.list_reminders,
      annotations: readOnly,
    },
    async (args) => onMac(ctx, "reminders", "list_reminders", args),
  );

  server.registerTool(
    "reminders_create",
    {
      title: "Create reminder",
      description:
        "Create a reminder in Apple Reminders (default list if none is given). If the Mac is offline this is queued; check queue_list first and edit a queued reminder instead of adding a near-duplicate.",
      inputSchema: schemas.reminders.create_reminder,
      annotations: write,
    },
    async (args) => onMac(ctx, "reminders", "create_reminder", args),
  );

  server.registerTool(
    "reminders_update",
    {
      title: "Update reminder",
      description:
        "Update an existing reminder: rename, change notes/due date/priority, mark complete or incomplete, or move to another list. To change a reminder that is still queued, use queue_update instead.",
      inputSchema: schemas.reminders.update_reminder,
      annotations: write,
    },
    async (args) => onMac(ctx, "reminders", "update_reminder", args),
  );

  server.registerTool(
    "reminders_delete",
    {
      title: "Delete reminder",
      description: "Delete a reminder. Prefer marking it complete unless the user asked to delete it.",
      inputSchema: schemas.reminders.delete_reminder,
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
      inputSchema: schemas.notes.list_folders,
      annotations: readOnly,
    },
    async () => onMac(ctx, "notes", "list_folders", {}),
  );

  server.registerTool(
    "notes_search",
    {
      title: "Search notes",
      description: `Find notes by title (and optionally body text). With no query, returns the most recently modified notes.${queueNote}`,
      inputSchema: schemas.notes.search_notes,
      annotations: readOnly,
    },
    async (args) => onMac(ctx, "notes", "search_notes", args),
  );

  server.registerTool(
    "notes_get",
    {
      title: "Read note",
      description: "Get a note's full text by id.",
      inputSchema: schemas.notes.get_note,
      annotations: readOnly,
    },
    async (args) => onMac(ctx, "notes", "get_note", args),
  );

  server.registerTool(
    "notes_create",
    {
      title: "Create note",
      description:
        "Create a note in Apple Notes. The body is plain text; lines starting with '- ' become bullet points and '# ' headings. If the Mac is offline this is queued; edit a queued note with queue_update rather than creating another.",
      inputSchema: schemas.notes.create_note,
      annotations: write,
    },
    async (args) => onMac(ctx, "notes", "create_note", args),
  );

  server.registerTool(
    "notes_update",
    {
      title: "Update note",
      description:
        "Update an existing note. Use append to add text to the end (safest); body replaces the entire content. To change a note that is still queued, use queue_update instead.",
      inputSchema: schemas.notes.update_note,
      annotations: write,
    },
    async (args) => onMac(ctx, "notes", "update_note", args),
  );

  server.registerTool(
    "notes_delete",
    {
      title: "Delete note",
      description: "Delete a note (it moves to Recently Deleted). Confirm with the user first.",
      inputSchema: schemas.notes.delete_note,
      annotations: destructive,
    },
    async (args) => onMac(ctx, "notes", "delete_note", args),
  );
}
