import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { type MacApp, isRead, schemaFor, schemas, summarize } from "./actions";
import {
  type ActivityApp,
  activityForUndo,
  consumeChange,
  limitMessage,
  listActivity,
  markUndone,
  recordActivity,
} from "./activity";
import { findFreeSlots } from "./free-time";
import { type CalendarContext, type CalendarUndo, ICloudAuthError, UNDO, icloudCalendar } from "./icloud";
import { icloudContacts, resolveAttendees } from "./icloud-contacts";
import { type QueuedCommand, cancelQueued, getCommand, listQueue, runOnMac, updateQueued } from "./queue";
import { addDays, formatInZone } from "./tz";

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

const PRO_QUEUE_NOTE = "RezPoint Pro keeps changes waiting until the Mac is back.";

/** Count a change against the monthly allowance. Returns an error result when Free is used up. */
async function guardChange(ctx: ToolContext): Promise<ToolResult | null> {
  try {
    const usage = await consumeChange(ctx.token);
    if (usage && usage.allowed === false) return text(limitMessage(usage, ctx.origin), true);
  } catch (err) {
    console.error("usage_consume", err);
  }
  return null;
}

/** Log an iCloud change for the Activity tab, with undo data when there is some. Never fails the tool. */
async function logChange(ctx: ToolContext, app: ActivityApp, action: string, params: Record<string, unknown>, result: unknown) {
  try {
    const out = (result ?? {}) as Record<string | symbol, unknown>;
    const item = (out.created ?? out.updated ?? out.deleted) as { title?: string; name?: string } | undefined;
    const title = item?.title ?? item?.name;
    const undo = (out[UNDO] as CalendarUndo | undefined) ?? null;
    await recordActivity(ctx.token, app, action, { ...dropUndefined(params), ...(title ? { _title: title } : {}) }, undo);
  } catch (err) {
    console.error("activity_record", err);
  }
}

const icloudAuthMessage = (ctx: ToolContext) =>
  `iCloud rejected the saved app-specific password (it may have been revoked). Ask the user to reconnect iCloud at ${ctx.origin}/dashboard.`;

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

/** Oldest Mac helper that can set repeats: Calendar since 0.3.0, Reminders since 0.4.0 (RezPoint Helper.app). */
const REPEAT_AGENT_VERSION: Record<string, number[]> = { calendar: [0, 3, 0], reminders: [0, 4, 0] };
/** Oldest Mac helper that knows "- [ ] " lines. Older ones would add "[ ]" to the note as text. */
const CHECKLIST_AGENT_VERSION = [0, 6, 0];
/** Oldest Mac helper whose renamed notes keep their title. Older ones don't change the first line, so the old title comes back. */
const RENAME_AGENT_VERSION = [0, 6, 1];
const CHECK_ITEM = /^\s*[-*]\s+\[[ xX]?\]\s/m;

function agentAtLeast(ctx: ToolContext, need: number[]) {
  const v = String(ctx.agent.info?.version ?? "0").split(".").map((n) => Number(n) || 0);
  for (let i = 0; i < 3; i++) {
    if ((v[i] ?? 0) !== need[i]) return (v[i] ?? 0) > need[i];
  }
  return true;
}

/** What to tell the user if their Mac helper is too old for this change, or null if it's fine. */
function helperTooOld(ctx: ToolContext, app: string, action: string, params: Record<string, unknown>) {
  const update = `Ask them to update it: on ${ctx.origin}/dashboard, Setup → "Reinstall or move to another Mac", run the new command on their Mac`;
  if (params.repeat !== undefined && !agentAtLeast(ctx, REPEAT_AGENT_VERSION[app] ?? [0, 4, 0])) {
    return `The user's Mac helper is too old to set repeating ${app === "reminders" ? "reminders" : "events"}. ${update}, and allow "RezPoint Helper" when macOS asks (including full access to Reminders). Nothing was changed.`;
  }
  const hasChecklist = [params.body, params.append].some((t) => typeof t === "string" && CHECK_ITEM.test(t));
  if (app === "notes" && hasChecklist && !agentAtLeast(ctx, CHECKLIST_AGENT_VERSION)) {
    return `The user's Mac helper is too old to make checklists. ${update}, then follow "Add checklists to Notes" in Setup. Nothing was changed. A bulleted list ("- ") works without updating.`;
  }
  const renames = action === "update_note" && params.title !== undefined && params.body === undefined;
  if (app === "notes" && renames && !agentAtLeast(ctx, RENAME_AGENT_VERSION)) {
    return `The user's Mac helper is too old to rename notes: the old title would come back the next time the note is edited. ${update}. Nothing was changed. The user can also change the note's first line in Notes, which is its title.`;
  }
  return null;
}

/** Whether Claude can make checklists in Notes, from what the Mac helper last reported. */
function checklistStatus(ctx: ToolContext) {
  if (!ctx.agent.configured) return "need the Mac helper";
  const step = `the user follows "Add checklists to Notes" in Setup at ${ctx.origin}/dashboard`;
  switch (ctx.agent.info?.checklists) {
    case "ready":
      return "available";
    case "unsupported":
      return "need a newer macOS; until then checklists are added as bullets";
    case undefined:
      return `need an updated Mac helper; use bullets until ${step}`;
    default:
      return `new ones are added as bullets until ${step}`;
  }
}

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

  const tooOld = helperTooOld(ctx, app, action, params);
  if (tooOld) return text(tooOld, true);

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

  if (!read) {
    const blocked = await guardChange(ctx);
    if (blocked) return blocked;
  }

  const cmd = await runOnMac(ctx.token, app, action, dropUndefined(params), { isRead: read, wait: online });
  switch (cmd.status) {
    case "succeeded":
      return text("result" in cmd && cmd.result != null ? cmd.result : { ok: true });
    case "expired":
      return text(
        `This change expired before the Mac came back online.${ctx.plan === "free" ? ` ${PRO_QUEUE_NOTE}` : ""}`,
        true,
      );
    case "failed":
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
          : `The user's Mac is offline. This change will apply automatically when it's back. ${QUEUE_POLICY[ctx.plan]}${ctx.plan === "free" ? ` ${PRO_QUEUE_NOTE}` : ""}`,
        expires_at: cmd.expires_at ? formatInZone(new Date(cmd.expires_at), ctx.timeZone) : "never",
        queued_changes: await queueView(ctx),
        hint: EDIT_HINT,
      });
  }
}

type CalendarAction = keyof typeof icloudCalendar;

/** Calendar goes straight to iCloud when connected, otherwise to the Mac helper. */
async function calendar(ctx: ToolContext, action: Exclude<CalendarAction, "undo">, params: Record<string, unknown>) {
  const read = isRead("calendar", action);
  let payload = params;

  if (Array.isArray(params.attendees)) {
    if (!ctx.icloud) {
      return text(
        `Inviting guests needs iCloud Calendar (Apple's Mac scripting can't send invitations). Connect iCloud at ${ctx.origin}/dashboard, or leave out attendees.`,
        true,
      );
    }
    try {
      const { attendees, problems } = await resolveAttendees(ctx.icloud, params.attendees as string[]);
      if (problems.length) return text(`Couldn't work out every guest: ${problems.join(" ")}`, true);
      payload = { ...params, attendees };
    } catch (err) {
      if (err instanceof ICloudAuthError) return text(icloudAuthMessage(ctx), true);
      return text(`Couldn't look up guests in iCloud Contacts: ${(err as Error).message}`, true);
    }
  }

  if (!ctx.icloud) {
    if (ctx.icloudError && !ctx.agent.configured) return text(ctx.icloudError, true);
    return onMac(ctx, "calendar", action, params);
  }
  if (!read) {
    const blocked = await guardChange(ctx);
    if (blocked) return blocked;
  }
  try {
    const fn = icloudCalendar[action] as (c: CalendarContext, p: Record<string, unknown>) => Promise<unknown>;
    const result = await fn({ creds: ctx.icloud, timeZone: ctx.timeZone }, dropUndefined(payload));
    if (!read) await logChange(ctx, "calendar", action, params, result);
    return text(result);
  } catch (err) {
    if (err instanceof ICloudAuthError) return text(icloudAuthMessage(ctx), true);
    return text(`iCloud Calendar error: ${(err as Error).message}`, true);
  }
}

/** The day before a date or date-time, as a date (so earlier-starting events are included). */
function dayBefore(value: string) {
  return addDays(value.slice(0, 10), -1);
}

/** Events in a range from iCloud or the Mac helper, for free-time search. */
async function busyEvents(ctx: ToolContext, start: string, end: string, calendars?: string[]) {
  const wanted = calendars?.map((c) => c.trim().toLowerCase());
  const keep = (e: { calendar?: string }) => !wanted?.length || wanted.includes(String(e.calendar ?? "").toLowerCase());
  if (ctx.icloud) {
    const res = await icloudCalendar.list_events({ creds: ctx.icloud, timeZone: ctx.timeZone }, { start, end, limit: 2000 });
    return res.events.filter(keep);
  }
  if (!ctx.agent.configured) throw new Error(`Calendar isn't connected yet. Set it up at ${ctx.origin}/dashboard`);
  if (!agentOnline(ctx)) throw new Error("The user's Mac is offline and iCloud Calendar isn't connected, so the calendar can't be read right now.");
  const cmd = await runOnMac(ctx.token, "calendar", "list_events", { start, end, limit: 2000 }, { isRead: true, wait: true });
  if (cmd.status !== "succeeded" || !("result" in cmd)) throw new Error("The Mac didn't answer in time. Try again in a moment.");
  const events = ((cmd.result as { events?: { start: string; end: string; all_day: boolean; calendar?: string }[] }).events ?? []);
  return events.filter(keep);
}

const readOnly = { readOnlyHint: true, destructiveHint: false, openWorldHint: false } as const;
/** Only adds something new; nothing that exists is changed. */
const create = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;
/** Changes, overwrites or deletes something that exists. Claude's directory requires destructiveHint for these. */
const destructive = { readOnlyHint: false, destructiveHint: true, openWorldHint: false } as const;
/** Events can email invitations to guests, so these reach people outside the user's account. */
const createInviting = { ...create, openWorldHint: true } as const;
const destructiveInviting = { ...destructive, openWorldHint: true } as const;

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
        note_checklists: checklistStatus(ctx),
        contacts: ctx.icloud ? "available (iCloud)" : "needs iCloud (connect on the dashboard)",
        invitations: ctx.icloud ? "available: add attendees to events" : "need iCloud Calendar",
        time_zone: ctx.timeZone,
        time_zone_source: ctx.timeZoneSource,
        local_now: formatInZone(new Date(), ctx.timeZone),
        plan: ctx.plan,
        plan_limits:
          ctx.plan === "pro"
            ? "Pro: unlimited changes, queue never expires, 30-day history with undo."
            : "Free: 200 changes a month (lookups are free), 7-day history. Pro adds unlimited changes, a queue that never expires and undo.",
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
      annotations: destructive,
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

      const tooOld = helperTooOld(ctx, current.app, current.action, parsed.data as Record<string, unknown>);
      if (tooOld) return text(tooOld, true);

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
        "Create an event in Apple Calendar. If no calendar is given, the main calendar is used. Defaults to 1 hour when end is omitted; a date without a time makes an all-day event (end is the inclusive last day). Use repeat for recurring events (daily, weekly on chosen days, monthly, yearly).",
      inputSchema: schemas.calendar.create_event,
      annotations: createInviting,
    },
    async (args) => calendar(ctx, "create_event", args),
  );

  server.registerTool(
    "calendar_update_event",
    {
      title: "Update calendar event",
      description:
        "Change fields of an existing event, found by the id returned from list/create. For a recurring event this changes the whole series. repeat changes or (with null) stops the repeat pattern.",
      inputSchema: schemas.calendar.update_event,
      annotations: destructiveInviting,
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
      annotations: destructiveInviting,
    },
    async (args) => calendar(ctx, "delete_event", args),
  );

  server.registerTool(
    "calendar_find_free_time",
    {
      title: "Find free time",
      description:
        "Find open time slots in the user's calendars, e.g. 'when am I free for an hour on Thursday?'. Looks at all calendars (or the ones named) within working hours on weekdays by default. All-day events such as birthdays don't block time unless count_all_day is set.",
      inputSchema: z.object({
        start: z.string().describe("Search from (date or date-time, user's time zone)."),
        end: z.string().describe("Search until (date or date-time). A date means the start of that day."),
        duration_minutes: z.number().int().min(5).max(24 * 60).describe("How long the free slot must be."),
        day_start: z.string().optional().describe('Earliest time of day, e.g. "09:00" (default).'),
        day_end: z.string().optional().describe('Latest time of day, e.g. "18:00" (default).'),
        include_weekends: z.boolean().optional(),
        count_all_day: z.boolean().optional().describe("Treat all-day events as busy."),
        calendars: z.array(z.string()).optional().describe("Only consider these calendars (by name)."),
        limit: z.number().int().min(1).max(50).optional().describe("Most slots to return (default 10)."),
      }),
      annotations: readOnly,
    },
    async ({ calendars, ...input }) => {
      try {
        // Look a day back so events that started before the window still count.
        const events = await busyEvents(ctx, dayBefore(input.start), input.end, calendars);
        return text(findFreeSlots(events, input, ctx.timeZone));
      } catch (err) {
        if (err instanceof ICloudAuthError) return text(icloudAuthMessage(ctx), true);
        return text((err as Error).message, true);
      }
    },
  );

  // -------------------------------------------------------------- contacts
  const needContacts = () =>
    text(
      `Contacts work through iCloud. Connect iCloud (app-specific password) at ${ctx.origin}/dashboard to look up and add contacts.`,
      true,
    );

  server.registerTool(
    "contacts_search",
    {
      title: "Search contacts",
      description:
        "Find people in the user's iCloud Contacts by name, email, company or phone number. Use it to get someone's email before inviting them to an event.",
      inputSchema: z.object({
        query: z.string().describe("Name, email, company or part of a phone number."),
        limit: z.number().int().min(1).max(50).optional(),
      }),
      annotations: readOnly,
    },
    async (args) => {
      if (!ctx.icloud) return needContacts();
      try {
        return text(await icloudContacts.search(ctx.icloud, args));
      } catch (err) {
        if (err instanceof ICloudAuthError) return text(icloudAuthMessage(ctx), true);
        return text(`iCloud Contacts error: ${(err as Error).message}`, true);
      }
    },
  );

  const contactFields = {
    first_name: z.string().optional(),
    last_name: z.string().optional(),
    organization: z.string().optional(),
    birthday: z.string().optional().describe('YYYY-MM-DD, or --MM-DD when the year is unknown.'),
    notes: z.string().optional(),
  };

  server.registerTool(
    "contacts_create",
    {
      title: "Add contact",
      description: "Add a person to the user's iCloud Contacts. Search first to avoid duplicates.",
      inputSchema: z.object({
        ...contactFields,
        emails: z.array(z.string()).optional(),
        phones: z.array(z.string()).optional(),
      }),
      annotations: create,
    },
    async (args) => {
      if (!ctx.icloud) return needContacts();
      if (!args.first_name && !args.last_name && !args.organization) {
        return text("Give the contact a name or a company.", true);
      }
      const blocked = await guardChange(ctx);
      if (blocked) return blocked;
      try {
        const result = await icloudContacts.create(ctx.icloud, args);
        await logChange(ctx, "contacts", "create", args, { created: result.created });
        return text(result);
      } catch (err) {
        if (err instanceof ICloudAuthError) return text(icloudAuthMessage(ctx), true);
        return text(`iCloud Contacts error: ${(err as Error).message}`, true);
      }
    },
  );

  server.registerTool(
    "contacts_update",
    {
      title: "Update contact",
      description:
        "Change a contact found with contacts_search. Use add_emails/add_phones to add without removing existing ones; emails/phones replace the whole list.",
      inputSchema: z.object({
        id: z.string().describe("Contact id from contacts_search."),
        ...contactFields,
        emails: z.array(z.string()).optional().describe("Replace all email addresses."),
        phones: z.array(z.string()).optional().describe("Replace all phone numbers."),
        add_emails: z.array(z.string()).optional(),
        add_phones: z.array(z.string()).optional(),
      }),
      annotations: destructive,
    },
    async (args) => {
      if (!ctx.icloud) return needContacts();
      const blocked = await guardChange(ctx);
      if (blocked) return blocked;
      try {
        const result = await icloudContacts.update(ctx.icloud, args);
        await logChange(ctx, "contacts", "update", args, { updated: result.updated });
        return text(result);
      } catch (err) {
        if (err instanceof ICloudAuthError) return text(icloudAuthMessage(ctx), true);
        return text(`iCloud Contacts error: ${(err as Error).message}`, true);
      }
    },
  );

  // -------------------------------------------------------------- activity
  server.registerTool(
    "activity_recent",
    {
      title: "Recent changes",
      description:
        "List recent changes made through RezPoint (events, reminders, notes, contacts), newest first, with ids that undo_change accepts. Use it for 'what did you change?' or before undoing.",
      inputSchema: z.object({ limit: z.number().int().min(1).max(50).optional() }),
      annotations: readOnly,
    },
    async ({ limit }) => {
      const rows = await listActivity(token, limit ?? 15);
      return text({
        plan: ctx.plan,
        history: ctx.plan === "pro" ? "last 30 days" : "last 7 days (Pro keeps 30 days and can undo)",
        changes: rows.map((r) => ({
          id: r.id,
          summary: summarize(r.app, r.action, r.params),
          when: formatInZone(new Date(r.created_at), ctx.timeZone),
          via: r.via,
          can_undo: ctx.plan === "pro" && r.undoable,
          undone: !!r.undone_at,
        })),
      });
    },
  );

  server.registerTool(
    "undo_change",
    {
      title: "Undo a change",
      description:
        "Undo a change to iCloud Calendar made through RezPoint: removes an added event, restores an edited one, or brings back a deleted one. Pass the id from activity_recent, or last=true for the most recent undoable change. Pro feature.",
      inputSchema: z.object({
        id: z.string().uuid().optional(),
        last: z.boolean().optional().describe("Undo the most recent undoable change."),
      }),
      annotations: destructiveInviting,
    },
    async ({ id, last }) => {
      if (!id && !last) return text("Pass the id of a change from activity_recent, or last=true.", true);
      if (ctx.plan !== "pro") {
        return text(
          `Undo is part of RezPoint Pro. The user can upgrade at ${ctx.origin}/dashboard. Without it, make the opposite change instead (for example, delete the event that was added).`,
          true,
        );
      }
      const row = await activityForUndo(token, id ?? null);
      if (!row) return text("There's no change that can be undone (only iCloud Calendar changes from the last 30 days can).", true);
      if (!ctx.icloud) return text(`iCloud isn't connected anymore, so this change can't be undone. Reconnect at ${ctx.origin}/dashboard.`, true);
      try {
        const result = await icloudCalendar.undo({ creds: ctx.icloud, timeZone: ctx.timeZone }, row.undo);
        await markUndone(token, row.id);
        return text({ ...result, change: summarize(row.app, row.action, row.params) });
      } catch (err) {
        if (err instanceof ICloudAuthError) return text(icloudAuthMessage(ctx), true);
        return text(`Couldn't undo: ${(err as Error).message}`, true);
      }
    },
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
        "Create a reminder in Apple Reminders (default list if none is given). Use repeat with a due date for recurring reminders (e.g. every Sunday, the 1st of each month). If the Mac is offline this is queued; check queue_list first and edit a queued reminder instead of adding a near-duplicate.",
      inputSchema: schemas.reminders.create_reminder,
      annotations: create,
    },
    async (args) => {
      if (args.repeat && !args.due) return text("A repeating reminder needs a due date (when the first one is due).", true);
      return onMac(ctx, "reminders", "create_reminder", args);
    },
  );

  server.registerTool(
    "reminders_update",
    {
      title: "Update reminder",
      description:
        "Update an existing reminder: rename, change notes/due date/priority, change or stop how it repeats, mark complete or incomplete, or move to another list. To change a reminder that is still queued, use queue_update instead.",
      inputSchema: schemas.reminders.update_reminder,
      annotations: destructive,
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
      description:
        "Get a note's full text by id. If it has a checklist, `checklist` lists the items, with '- [x] ' for the ones that are ticked.",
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
        "Create a note in Apple Notes. The body is plain text; lines starting with '- ' become bullet points, '- [ ] ' checklist items the user can tick off ('- [x] ' for ticked) and '# ' headings. Use a checklist when the user wants one; if they just ask for a list, use bullets and offer to make it a checklist. If the Mac is offline this is queued; edit a queued note with queue_update rather than creating another.",
      inputSchema: schemas.notes.create_note,
      annotations: create,
    },
    async (args) => onMac(ctx, "notes", "create_note", args),
  );

  server.registerTool(
    "notes_update",
    {
      title: "Update note",
      description:
        "Update an existing note. Use append to add text to the end (safest); body replaces the entire content. title renames the note: a note's title is its first line, so that line is replaced and the rest stays. append and body take the same formatting as notes_create: append '- [ ] ' lines to add to a checklist at the end of a note, which keeps its ticks. To change a note that is still queued, use queue_update instead.",
      inputSchema: schemas.notes.update_note,
      annotations: destructive,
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
