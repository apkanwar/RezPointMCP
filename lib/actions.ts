import { z } from "zod";
import type { App } from "./queue";
import { describeRepeat, repeatSchema } from "./recurrence";

// Every action the Mac helper can run: its input schema (shared by the MCP
// tool and by queue edits), whether it only reads, and a plain-language
// summary used when showing the queue.

const dateTime = z
  .string()
  .describe(
    "ISO 8601 date-time, e.g. 2026-10-02T15:30:00. Without an offset it is interpreted in the user's time zone (see apple_status).",
  );
const dateOnlyOrTime = z
  .string()
  .describe("ISO 8601 date (2026-10-02) or date-time (2026-10-02T09:00:00), in the user's time zone unless an offset is given.");
const priority = z.enum(["none", "low", "medium", "high"]);
const repeat = repeatSchema
  .optional()
  .describe("Make it repeat, e.g. {frequency: \"weekly\", weekdays: [\"mon\", \"wed\"]} or {frequency: \"monthly\", month_day: 1, count: 12}.");
const repeatUpdate = repeatSchema
  .nullable()
  .optional()
  .describe("Change how it repeats (replaces the old pattern), or null to stop repeating.");
const attendees = z
  .array(z.string().min(1))
  .optional()
  .describe(
    "Guests to invite: email addresses or contact names (looked up in the user's iCloud contacts). iCloud emails them an invitation. On update this replaces the guest list; pass [] to remove all guests. Needs iCloud Calendar.",
  );

export const schemas = {
  calendar: {
    list_calendars: z.object({}),
    list_events: z.object({
      start: dateTime.describe("Range start (inclusive)."),
      end: dateTime.describe("Range end (exclusive)."),
      calendar: z.string().optional().describe("Only this calendar (by name)."),
      query: z.string().optional().describe("Case-insensitive text to match in the title, location or notes."),
      limit: z.number().int().min(1).max(200).optional(),
    }),
    create_event: z.object({
      title: z.string().min(1),
      start: dateTime,
      end: dateTime.optional(),
      all_day: z.boolean().optional(),
      calendar: z.string().optional().describe("Calendar name (see calendar_list_calendars)."),
      location: z.string().optional(),
      notes: z.string().optional(),
      url: z.string().optional(),
      alert_minutes_before: z.number().int().min(0).optional().describe("Add a notification this many minutes before the start."),
      attendees,
      repeat,
    }),
    update_event: z.object({
      id: z.string().describe("Event id from calendar_list_events."),
      calendar: z.string().optional().describe("Calendar the event is in, if known (faster lookup)."),
      title: z.string().optional(),
      start: dateTime.optional(),
      end: dateTime.optional(),
      all_day: z.boolean().optional(),
      location: z.string().optional(),
      notes: z.string().optional(),
      url: z.string().optional(),
      attendees,
      repeat: repeatUpdate,
    }),
    delete_event: z.object({ id: z.string(), calendar: z.string().optional() }),
  },
  reminders: {
    list_lists: z.object({}),
    list_reminders: z.object({
      list: z.string().optional().describe("Only this list (by name)."),
      include_completed: z.boolean().optional(),
      due_before: dateOnlyOrTime.optional().describe("Only reminders due before this time."),
      query: z.string().optional().describe("Case-insensitive text to match in the title or notes."),
      limit: z.number().int().min(1).max(200).optional(),
    }),
    create_reminder: z.object({
      title: z.string().min(1),
      list: z.string().optional(),
      notes: z.string().optional(),
      due: dateOnlyOrTime.optional().describe("Due date. A date without a time creates an all-day reminder."),
      remind_at: dateTime.optional().describe("When to show the notification (defaults to due time if it has one)."),
      priority: priority.optional(),
      flagged: z.boolean().optional(),
      repeat: repeat.describe("Make it repeat (needs a due date), e.g. {frequency: \"weekly\", weekdays: [\"sun\"]}."),
    }),
    update_reminder: z.object({
      id: z.string().describe("Reminder id from reminders_list."),
      title: z.string().optional(),
      notes: z.string().optional(),
      due: dateOnlyOrTime.nullable().optional().describe("New due date, or null to clear it."),
      priority: priority.optional(),
      flagged: z.boolean().optional(),
      completed: z.boolean().optional(),
      list: z.string().optional().describe("Move the reminder to this list."),
      repeat: repeatUpdate,
    }),
    delete_reminder: z.object({ id: z.string() }),
  },
  notes: {
    list_folders: z.object({}),
    search_notes: z.object({
      query: z.string().optional(),
      search_body: z.boolean().optional().describe("Also match note body text (slower)."),
      folder: z.string().optional().describe("Only this folder (by name)."),
      limit: z.number().int().min(1).max(100).optional(),
    }),
    get_note: z.object({ id: z.string() }),
    create_note: z.object({
      title: z.string().min(1),
      body: z.string().optional(),
      folder: z.string().optional().describe("Folder name; defaults to the default Notes folder."),
    }),
    update_note: z.object({
      id: z.string(),
      title: z.string().optional(),
      body: z.string().optional().describe("Replace the whole body with this text."),
      append: z.string().optional().describe("Text to append to the end of the note."),
      folder: z.string().optional().describe("Move the note to this folder."),
    }),
    delete_note: z.object({ id: z.string() }),
  },
} as const;

type Schemas = typeof schemas;
export type MacApp = keyof Schemas;
export type MacAction<A extends MacApp> = keyof Schemas[A] & string;

const READS = new Set([
  "calendar.list_calendars",
  "calendar.list_events",
  "reminders.list_lists",
  "reminders.list_reminders",
  "notes.list_folders",
  "notes.search_notes",
  "notes.get_note",
]);

export function isRead(app: string, action: string) {
  return READS.has(`${app}.${action}`);
}

export function schemaFor(app: string, action: string): z.ZodObject | null {
  const group = (schemas as Record<string, Record<string, z.ZodObject>>)[app];
  return group?.[action] ?? null;
}

// ---------------------------------------------------------------- summaries

type P = Record<string, unknown>;
const q = (v: unknown) => `“${String(v)}”`;

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-10-02T07:00:00" -> "Fri, Oct 2 at 7:00 AM" (as written, in the user's local time). */
export function prettyWhen(v: unknown): string {
  const m = typeof v === "string" ? /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(v) : null;
  if (!m) return String(v);
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  const day = `${DAYS[new Date(Date.UTC(y, mo - 1, d)).getUTCDay()]}, ${MONTHS[mo - 1]} ${d}`;
  if (m[4] === undefined) return day;
  const h = +m[4];
  return `${day} at ${h % 12 || 12}:${m[5]} ${h < 12 ? "AM" : "PM"}`;
}

const TIME_FIELDS = new Set(["due", "remind_at", "start", "end", "due_before"]);
const opt = (label: string, v: unknown) => (v === undefined || v === null || v === "" ? "" : ` ${label} ${v}`);

function changes(p: P, skip: string[] = ["id", "calendar"]) {
  const parts = Object.entries(p)
    .filter(([k]) => !skip.includes(k) && !k.startsWith("_"))
    .map(([k, v]) => {
      if (v === null) return `clear ${k.replace("_", " ")}`;
      if (Array.isArray(v)) return v.length ? `${k} → ${v.join(", ")}` : `no ${k}`;
      if (k === "repeat") return v === null ? "stop repeating" : `repeat → ${describeRepeat(v as never)}`;
      if (TIME_FIELDS.has(k)) return `${k.replace("_", " ")} → ${prettyWhen(v)}`;
      if (typeof v === "string") return `${k} → ${q(v.length > 60 ? `${v.slice(0, 57)}…` : v)}`;
      return `${k} → ${v}`;
    });
  return parts.length ? parts.join(", ") : "no changes";
}

const repeats = (p: P) => {
  const d = p.repeat ? describeRepeat(p.repeat as never) : null;
  return d ? `, repeating ${d}` : "";
};

const guests = (p: P) =>
  Array.isArray(p.attendees) && p.attendees.length ? `, inviting ${p.attendees.join(", ")}` : "";

/** One-line, human-readable description of a queued Mac command or a logged change. */
export function summarize(app: App | "contacts", action: string, p: P): string {
  switch (`${app}.${action}`) {
    case "reminders.create_reminder":
      return `Add reminder ${q(p.title)}${p.due ? ` due ${prettyWhen(p.due)}` : ""}${opt("in list", p.list)}${p.priority && p.priority !== "none" ? `, ${p.priority} priority` : ""}${repeats(p)}`;
    case "reminders.update_reminder":
      return p.completed === true && Object.keys(p).length === 2 ? "Mark a reminder as done" : `Change a reminder: ${changes(p)}`;
    case "reminders.delete_reminder":
      return "Delete a reminder";
    case "notes.create_note":
      return `Create note ${q(p.title)}${opt("in folder", p.folder)}`;
    case "notes.update_note":
      return p.append && Object.keys(p).length === 2
        ? `Add to a note: ${q(String(p.append).slice(0, 60))}`
        : `Change a note: ${changes(p)}`;
    case "notes.delete_note":
      return "Delete a note";
    case "calendar.create_event":
      return `Add event ${q(p.title)} on ${prettyWhen(p.start)}${opt("in", p.calendar)}${repeats(p)}${guests(p)}`;
    case "calendar.update_event":
      return p._title ? `Change ${q(p._title)}: ${changes(p)}` : `Change an event: ${changes(p)}`;
    case "calendar.delete_event":
      return p._title ? `Delete event ${q(p._title)}` : "Delete an event";
    case "contacts.create":
      return `Add contact ${q(p._title ?? [p.first_name, p.last_name].filter(Boolean).join(" "))}`;
    case "contacts.update":
      return p._title ? `Update contact ${q(p._title)}: ${changes(p)}` : `Update a contact: ${changes(p)}`;
    default:
      return `${app}.${action} ${JSON.stringify(p)}`;
  }
}
