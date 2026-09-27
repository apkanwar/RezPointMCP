import { addDays, dateInZone, formatInZone, parseInZone } from "./tz";

// Free-slot search over a list of busy events. Pure, so it's easy to test.

export type BusyEvent = { start: string; end: string; all_day: boolean; title?: string };

export type FreeTimeInput = {
  start: string; // window start (date or date-time, in `tz`)
  end: string; // window end
  duration_minutes: number;
  day_start?: string; // "09:00"
  day_end?: string; // "18:00"
  include_weekends?: boolean;
  count_all_day?: boolean; // all-day events (birthdays, holidays) don't block time unless set
  limit?: number;
};

export type Slot = { start: string; end: string; minutes: number };

function hm(v: string | undefined, fallback: string) {
  const m = (v ?? fallback).match(/^(\d{1,2}):(\d{2})$/);
  if (!m || Number(m[1]) > 24 || Number(m[2]) > 59) throw new Error(`Times of day look like "09:00" (got "${v}")`);
  return `${m[1].padStart(2, "0")}:${m[2]}`;
}

/** Busy interval in epoch ms. All-day events block the whole day(s) in the user's zone. */
function busyRange(e: BusyEvent, tz: string): [number, number] {
  if (e.all_day) {
    const s = parseInZone(e.start.length > 10 ? dateInZone(parseInZone(e.start, tz), tz) : e.start, tz).getTime();
    // iCloud reports the inclusive last day as a date; the Mac helper reports
    // the exclusive end as a date-time.
    const endExclusive =
      e.end.length > 10 ? parseInZone(e.end, tz).getTime() : parseInZone(addDays(e.end, 1), tz).getTime();
    return [s, Math.max(endExclusive, s + 1)];
  }
  return [Date.parse(e.start), Date.parse(e.end)];
}

export function findFreeSlots(events: BusyEvent[], input: FreeTimeInput, tz: string) {
  const need = Math.round(input.duration_minutes) * 60_000;
  if (!(need > 0)) throw new Error("duration_minutes must be more than 0");
  const windowStart = parseInZone(input.start, tz).getTime();
  const windowEnd = parseInZone(input.end, tz).getTime();
  if (!(windowEnd > windowStart)) throw new Error("end must be after start");
  if (windowEnd - windowStart > 62 * 86_400_000) throw new Error("Search at most two months at a time.");
  const dayStart = hm(input.day_start, "09:00");
  const dayEnd = hm(input.day_end, "18:00");
  if (dayEnd <= dayStart) throw new Error("day_end must be after day_start");

  const busy = events
    .filter((e) => input.count_all_day || !e.all_day)
    .map((e) => busyRange(e, tz))
    .filter(([s, e]) => e > s)
    .sort((a, b) => a[0] - b[0]);

  const slots: Slot[] = [];
  const limit = input.limit ?? 10;
  const firstDay = dateInZone(new Date(windowStart), tz);
  const lastDay = dateInZone(new Date(windowEnd), tz);

  for (let day = firstDay; day <= lastDay && slots.length < limit; day = addDays(day, 1)) {
    const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
    if (!input.include_weekends && (weekday === 0 || weekday === 6)) continue;

    // Working hours for this day, clipped to the search window. Using the zone
    // for each day keeps hours right across daylight-saving changes.
    let cursor = Math.max(parseInZone(`${day}T${dayStart}:00`, tz).getTime(), windowStart);
    const close = Math.min(
      dayEnd === "24:00" ? parseInZone(addDays(day, 1), tz).getTime() : parseInZone(`${day}T${dayEnd}:00`, tz).getTime(),
      windowEnd,
    );
    // Round the start up to the next 15 minutes so slots start on tidy times.
    cursor = Math.ceil(cursor / 900_000) * 900_000;

    for (const [bs, be] of busy) {
      if (be <= cursor) continue;
      if (bs >= close) break;
      if (bs - cursor >= need) slots.push(slot(cursor, bs, tz));
      cursor = Math.max(cursor, Math.ceil(be / 900_000) * 900_000);
      if (slots.length >= limit) break;
    }
    if (slots.length < limit && close - cursor >= need) slots.push(slot(cursor, close, tz));
  }

  return { time_zone: tz, duration_minutes: input.duration_minutes, working_hours: `${dayStart}–${dayEnd}`, slots: slots.slice(0, limit) };
}

function slot(from: number, to: number, tz: string): Slot {
  return { start: formatInZone(new Date(from), tz), end: formatInZone(new Date(to), tz), minutes: Math.round((to - from) / 60_000) };
}
