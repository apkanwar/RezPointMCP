import { z } from "zod";
import { dateInZone } from "./tz";

// Repeating events and reminders: one input shape for Claude, turned into an
// iCalendar RRULE (iCloud and Mac Calendar) or read back from one.

export const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
type Weekday = (typeof WEEKDAYS)[number];
const BYDAY: Record<Weekday, string> = { sun: "SU", mon: "MO", tue: "TU", wed: "WE", thu: "TH", fri: "FR", sat: "SA" };
const DAY_NAMES: Record<string, string> = { SU: "Sun", MO: "Mon", TU: "Tue", WE: "Wed", TH: "Thu", FR: "Fri", SA: "Sat" };

export const repeatSchema = z
  .object({
    frequency: z.enum(["daily", "weekly", "monthly", "yearly"]),
    interval: z.number().int().min(1).max(999).optional().describe("Every N days/weeks/months/years (default 1)."),
    weekdays: z
      .array(z.enum(WEEKDAYS))
      .min(1)
      .optional()
      .describe('Weekly only: which days, e.g. ["mon","wed","fri"]. Defaults to the start day.'),
    month_day: z
      .number()
      .int()
      .min(-1)
      .max(31)
      .refine((n) => n !== 0, "use 1–31, or -1 for the last day")
      .optional()
      .describe("Monthly only: day of the month (1–31, or -1 for the last day). Defaults to the start day."),
    until: z.string().optional().describe("Last date it can repeat on (YYYY-MM-DD). Use either until or count."),
    count: z.number().int().min(1).max(999).optional().describe("Total number of times, including the first."),
  })
  .refine((r) => !(r.until && r.count), { message: "Use either until or count, not both" })
  .refine((r) => !r.weekdays || r.frequency === "weekly", { message: "weekdays only applies to weekly repeats" })
  .refine((r) => r.month_day === undefined || r.frequency === "monthly", { message: "month_day only applies to monthly repeats" })
  .refine((r) => !r.until || /^\d{4}-\d{2}-\d{2}$/.test(r.until), { message: "until must be a date like 2026-12-31" });

export type Repeat = z.infer<typeof repeatSchema>;

/**
 * RRULE value (no "RRULE:" prefix). `untilValue` formats the end: iCalendar
 * needs a DATE for all-day items and a UTC DATE-TIME otherwise.
 */
export function toRRule(r: Repeat, untilValue?: (date: string) => string) {
  const parts = [`FREQ=${r.frequency.toUpperCase()}`];
  if (r.interval && r.interval > 1) parts.push(`INTERVAL=${r.interval}`);
  if (r.weekdays?.length) parts.push(`BYDAY=${[...new Set(r.weekdays)].map((d) => BYDAY[d]).join(",")}`);
  if (r.month_day !== undefined) parts.push(`BYMONTHDAY=${r.month_day}`);
  if (r.count) parts.push(`COUNT=${r.count}`);
  if (r.until) parts.push(`UNTIL=${untilValue ? untilValue(r.until) : r.until.replace(/-/g, "")}`);
  return parts.join(";");
}

const UNIT = { DAILY: "day", WEEKLY: "week", MONTHLY: "month", YEARLY: "year" } as const;

function ordinal(n: number) {
  if (n === -1) return "last day";
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${s}`;
}

/** "every 2 weeks on Mon, Wed until 2026-12-31" from an RRULE value or a Repeat. */
/** A UTC UNTIL (timed events) is shown as the date in `tz`. */
export function describeRepeat(rule: string | Repeat | null | undefined, tz?: string): string | null {
  if (!rule) return null;
  const rrule = typeof rule === "string" ? rule.replace(/^RRULE:/i, "") : toRRule(rule);
  const kv = Object.fromEntries(
    rrule
      .split(";")
      .map((p) => p.split("="))
      .filter((p) => p.length === 2)
      .map(([k, v]) => [k.toUpperCase(), v]),
  );
  const unit = UNIT[kv.FREQ as keyof typeof UNIT];
  if (!unit) return "repeats";
  const n = Number(kv.INTERVAL ?? 1);
  let out = n > 1 ? `every ${n} ${unit}s` : unit === "day" ? "daily" : `${unit}ly`;
  if (kv.BYDAY) {
    const days = kv.BYDAY.split(",").map((d: string) => DAY_NAMES[d.replace(/^[+-]?\d+/, "")] ?? d);
    out += days.length === 5 && !days.includes("Sat") && !days.includes("Sun") ? " on weekdays" : ` on ${days.join(", ")}`;
  }
  if (kv.BYMONTHDAY) out += ` on the ${ordinal(Number(kv.BYMONTHDAY))}`;
  if (kv.COUNT) out += `, ${kv.COUNT} times`;
  if (kv.UNTIL) {
    const u = kv.UNTIL as string;
    let date = `${u.slice(0, 4)}-${u.slice(4, 6)}-${u.slice(6, 8)}`;
    const m = /^(\d{8})T(\d{2})(\d{2})(\d{2})Z$/.exec(u);
    if (m && tz) date = dateInZone(new Date(`${date}T${m[2]}:${m[3]}:${m[4]}Z`), tz);
    out += ` until ${date}`;
  }
  return out;
}
