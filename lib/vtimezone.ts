import { type OffsetTransition, offsetMinutes, offsetTransitions } from "./tz";

// VTIMEZONE definitions built from the runtime's own time zone data (Intl), so
// events can be stored in local time (DTSTART;TZID=America/Toronto:...) and
// their repeat rules are evaluated on local dates rather than UTC ones.

const pad = (n: number, w = 2) => String(n).padStart(w, "0");
const WEEKDAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const YEARS_AHEAD = 20;

/** UTC offset as iCalendar writes it: -0500, +0530. */
function offsetText(minutes: number) {
  const a = Math.abs(minutes);
  return `${minutes < 0 ? "-" : "+"}${pad(Math.floor(a / 60))}${pad(a % 60)}`;
}

/** When a change happens, as wall time in the offset in force just before it (a Date whose UTC fields hold it). */
function onset(t: OffsetTransition) {
  return new Date(t.at.getTime() + t.from * 60000);
}

function stamp(local: Date) {
  return (
    `${local.getUTCFullYear()}${pad(local.getUTCMonth() + 1)}${pad(local.getUTCDate())}` +
    `T${pad(local.getUTCHours())}${pad(local.getUTCMinutes())}${pad(local.getUTCSeconds())}`
  );
}

function daysInMonth(local: Date) {
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 0)).getUTCDate();
}

/** Abbreviation such as EST or BST; null when Intl only knows "GMT+1"-style names. */
function shortName(tz: string, at: Date) {
  try {
    const name = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "short" })
      .formatToParts(at)
      .find((p) => p.type === "timeZoneName")?.value;
    return name && /^[A-Z]{2,5}$/.test(name) ? name : null;
  } catch {
    return null;
  }
}

/**
 * A yearly rule ("2nd Sunday of March at 02:00") that every one of these
 * changes follows, as RRULE parts, or null when they don't share one.
 */
function yearlyRule(changes: OffsetTransition[]): string | null {
  const first = onset(changes[0]);
  const time = stamp(first).slice(9);
  const month = first.getUTCMonth();
  const weekday = first.getUTCDay();
  const nth = Math.ceil(first.getUTCDate() / 7);
  const candidates = [nth <= 4 ? nth : null, first.getUTCDate() + 7 > daysInMonth(first) ? -1 : null].filter(
    (n): n is number => n !== null,
  );
  for (const n of candidates) {
    const fits = changes.every((c) => {
      const l = onset(c);
      const day = l.getUTCDate();
      return (
        l.getUTCMonth() === month &&
        l.getUTCDay() === weekday &&
        stamp(l).slice(9) === time &&
        (n === -1 ? day + 7 > daysInMonth(l) : Math.ceil(day / 7) === n)
      );
    });
    if (fits) return `FREQ=YEARLY;BYMONTH=${month + 1};BYDAY=${n}${WEEKDAYS[weekday]}`;
  }
  return null;
}

function observance(tz: string, from: number, to: number, start: string, extra: string[], nameAt: Date) {
  const kind = to > from ? "DAYLIGHT" : "STANDARD";
  const name = shortName(tz, nameAt);
  return [
    `BEGIN:${kind}`,
    `DTSTART:${start}`,
    ...extra,
    `TZOFFSETFROM:${offsetText(from)}`,
    `TZOFFSETTO:${offsetText(to)}`,
    ...(name ? [`TZNAME:${name}`] : []),
    `END:${kind}`,
  ];
}

const cache = new Map<string, string>();

/**
 * VTIMEZONE for an IANA zone, accurate from the start of `year - 1` (earlier
 * times get that year's opening offset). Regular daylight saving is written as
 * yearly rules (as Apple Calendar does), so it holds indefinitely; irregular
 * zones list each change for 20 years ahead.
 */
export function buildVTimezone(tz: string, year: number): string {
  const key = `${tz}|${year}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const from = new Date(Date.UTC(year - 1, 0, 1));
  const to = new Date(Date.UTC(year + YEARS_AHEAD, 0, 1));
  const changes = offsetTransitions(tz, from, to);
  const lines = ["BEGIN:VTIMEZONE", `TZID:${tz}`];

  if (!changes.length) {
    const off = offsetMinutes(from, tz);
    lines.push(...observance(tz, off, off, "19700101T000000", [], from));
  } else {
    // Group the changes by kind (e.g. -0500 → -0400 and back).
    const groups = new Map<string, OffsetTransition[]>();
    for (const c of changes) {
      const k = `${c.from}>${c.to}`;
      groups.set(k, [...(groups.get(k) ?? []), c]);
    }
    // A yearly rule needs exactly one change of that kind in every year of the window.
    const span = YEARS_AHEAD + 1;
    const once = (g: OffsetTransition[]) => new Set(g.map((c) => onset(c).getUTCFullYear())).size === span;
    const rules = [...groups.values()].map((g) => (g.length === span && once(g) ? yearlyRule(g) : null));
    const regular = groups.size === 2 && rules.every(Boolean);

    // What applied before the first change, so times early in the window resolve too.
    const off = changes[0].from;
    lines.push(...observance(tz, off, off, "19700101T000000", [], from));
    [...groups.values()].forEach((g, i) => {
      const head = g[0];
      // One RDATE per line, repeating DTSTART: ical.js reads only the first value of
      // each RDATE and skips DTSTART once a component has RDATEs.
      const extra = regular ? [`RRULE:${rules[i]}`] : g.map((c) => `RDATE:${stamp(onset(c))}`);
      lines.push(...observance(tz, head.from, head.to, stamp(onset(head)), extra, head.at));
    });
  }

  lines.push("END:VTIMEZONE");
  const text = lines.join("\r\n");
  cache.set(key, text);
  return text;
}
