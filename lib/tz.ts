// IANA time zone helpers built on Intl (no dependencies).

const validity = new Map<string, boolean>();

export function isValidTimeZone(tz: string) {
  let ok = validity.get(tz);
  if (ok === undefined) {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: tz });
      ok = true;
    } catch {
      ok = false;
    }
    if (validity.size < 1000) validity.set(tz, ok);
  }
  return ok;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(tz: string) {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatters.set(tz, f);
  }
  return f;
}

/** Offset of `tz` from UTC at `date`, in minutes (e.g. -240 for EDT). */
export function offsetMinutes(date: Date, tz: string) {
  const parts = formatter(tz).formatToParts(date);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000);
}

const pad = (n: number) => String(n).padStart(2, "0");

/** ISO 8601 in `tz` with its offset, e.g. 2026-10-02T15:30:00-04:00. */
export function formatInZone(date: Date, tz: string) {
  const off = offsetMinutes(date, tz);
  const local = new Date(date.getTime() + off * 60000);
  const sign = off >= 0 ? "+" : "-";
  const a = Math.abs(off);
  return (
    `${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}` +
    `T${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}:${pad(local.getUTCSeconds())}` +
    `${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`
  );
}

/** YYYY-MM-DD of `date` in `tz`. */
export function dateInZone(date: Date, tz: string) {
  return formatInZone(date, tz).slice(0, 10);
}

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const NAIVE = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?$/;

export function isDateOnly(s: string) {
  return DATE_ONLY.test(s);
}

/**
 * Parse an ISO date-time. Strings with Z/offset are absolute; naive
 * date-times (and date-only strings, as local midnight) are read in `tz`.
 */
export function parseInZone(s: string, tz: string): Date {
  const m = NAIVE.exec(s) ?? (DATE_ONLY.test(s) ? [...(DATE_ONLY.exec(s) as RegExpExecArray), "00", "00", "00"] : null);
  if (!m) {
    const d = new Date(s);
    if (isNaN(d.getTime())) throw new Error(`Invalid date: ${s}`);
    return d;
  }
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0));
  // Two passes handle DST transitions.
  let t = guess - offsetMinutes(new Date(guess), tz) * 60000;
  t = guess - offsetMinutes(new Date(t), tz) * 60000;
  return new Date(t);
}

/** Add whole days to a YYYY-MM-DD string. */
export function addDays(date: string, days: number) {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

export type OffsetTransition = { at: Date; from: number; to: number };

/** Changes of `tz`'s UTC offset in [from, to): DST starts and ends, and permanent shifts. */
export function offsetTransitions(tz: string, from: Date, to: Date): OffsetTransition[] {
  const DAY = 86400000;
  const MINUTE = 60000;
  const out: OffsetTransition[] = [];
  let t = Math.floor(from.getTime() / MINUTE) * MINUTE;
  let off = offsetMinutes(new Date(t), tz);
  while (t < to.getTime()) {
    const next = Math.min(t + DAY, to.getTime());
    const nextOff = offsetMinutes(new Date(next), tz);
    if (nextOff !== off) {
      // The offset is `off` at lo and something else at hi: narrow to the minute.
      let lo = t;
      let hi = next;
      while (hi - lo > MINUTE) {
        const mid = lo + Math.floor((hi - lo) / 2 / MINUTE) * MINUTE;
        if (offsetMinutes(new Date(mid), tz) === off) lo = mid;
        else hi = mid;
      }
      const after = offsetMinutes(new Date(hi), tz);
      out.push({ at: new Date(hi), from: off, to: after });
      t = hi;
      off = after;
      continue;
    }
    t = next;
  }
  return out;
}
