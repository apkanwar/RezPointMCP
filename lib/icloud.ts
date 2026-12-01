import ICAL from "ical.js";
import { type DAVCalendar, createDAVClient } from "tsdav";
import { type Repeat, describeRepeat, toRRule } from "./recurrence";
import { addDays, dateInZone, formatInZone, isDateOnly, isValidTimeZone, parseInZone } from "./tz";
import { buildVTimezone } from "./vtimezone";

// Apple Calendar via iCloud CalDAV, used when the user connected iCloud with
// an app-specific password. Works without a Mac.

export type ICloudCredentials = { appleId: string; password: string };

const SERVER_URL = () => process.env.CALDAV_SERVER_URL ?? "https://caldav.icloud.com";
const PRODID = "-//RezPointMCP//EN";

export class ICloudAuthError extends Error {
  constructor() {
    super(
      "Apple didn't accept these iCloud details. Check the Apple ID, and use an app-specific password (not your regular Apple ID password).",
    );
  }
}

export function basicAuth(c: ICloudCredentials) {
  return `Basic ${Buffer.from(`${c.appleId}:${c.password}`).toString("base64")}`;
}

/** Check credentials with a single PROPFIND before the heavier discovery. */
async function checkAuth(c: ICloudCredentials) {
  const res = await fetch(SERVER_URL(), {
    method: "PROPFIND",
    headers: { authorization: basicAuth(c), depth: "0", "content-type": "application/xml; charset=utf-8" },
    body: '<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:current-user-principal/></d:prop></d:propfind>',
    signal: AbortSignal.timeout(15000),
  });
  if (res.status === 401 || res.status === 403) throw new ICloudAuthError();
  if (!res.ok && res.status !== 207) throw new Error(`iCloud returned HTTP ${res.status}`);
}

async function connect(c: ICloudCredentials) {
  await checkAuth(c);
  const client = await createDAVClient({
    serverUrl: SERVER_URL(),
    credentials: { username: c.appleId, password: c.password },
    authMethod: "Basic",
    defaultAccountType: "caldav",
  });
  const calendars = (await client.fetchCalendars()).filter((cal) => cal.components?.includes("VEVENT"));
  return { client, calendars };
}

type Session = Awaited<ReturnType<typeof connect>>;

function calendarName(cal: DAVCalendar) {
  return typeof cal.displayName === "string" && cal.displayName ? cal.displayName : cal.url.split("/").filter(Boolean).pop()!;
}

/** Verify credentials and return the calendar names (used when connecting). */
export async function verifyICloud(c: ICloudCredentials) {
  const { calendars } = await connect(c);
  return calendars.map(calendarName);
}

// ------------------------------------------------------------------- undo

/** How to reverse an iCloud Calendar change (stored in the activity log). */
export type CalendarUndo =
  | { kind: "delete"; url: string }
  | { kind: "restore"; url: string; data: string }
  | { kind: "recreate"; calendar_url: string; filename: string; data: string };

/** Undo data rides on action results under a symbol key, so JSON output to Claude never includes it. */
export const UNDO = Symbol("undo");
export type WithUndo<T> = T & { [UNDO]?: CalendarUndo };

function withUndo<T extends object>(value: T, undo: CalendarUndo): WithUndo<T> {
  return Object.assign(value, { [UNDO]: undo });
}

export type Attendee = { email: string; name?: string };

// --------------------------------------------------------------- iCalendar

function registerTimezones(vcal: ICAL.Component) {
  for (const vtz of vcal.getAllSubcomponents("vtimezone")) {
    const tzid = vtz.getFirstPropertyValue("tzid");
    if (typeof tzid === "string" && !ICAL.TimezoneService.has(tzid)) ICAL.TimezoneService.register(vtz);
  }
}

/** Parse calendar data, filling in VTIMEZONEs it references but leaves out. */
function parseCalendar(data: string) {
  const vcal = ICAL.Component.fromString(data);
  registerTimezones(vcal);
  addMissingTimezones(vcal);
  return vcal;
}

type When = { date: string } | { dateTime: Date };

/** TZID of a date-time: its zone's, the raw TZID when ical.js had no VTIMEZONE for it, or "floating". */
function tzidOf(t: ICAL.Time): string | undefined {
  const id = t.zone?.tzid;
  return id && id !== "floating" ? id : ((t as unknown as { timezone?: string }).timezone ?? id);
}

const isUtc = (tzid: string | undefined) => !!tzid && /^(UTC|Z|GMT|Etc\/UTC|Etc\/GMT)$/i.test(tzid);

/** ICAL.Time -> absolute instant (or all-day date), honouring TZID/floating times. */
function whenOf(t: ICAL.Time, userTz: string): When {
  if (t.isDate) return { date: t.toString().slice(0, 10) };
  const tzid = tzidOf(t);
  if (isUtc(tzid)) return { dateTime: t.toJSDate() };
  const naive = t.toString().replace(/Z$/, "").slice(0, 19);
  // IANA names are read with the runtime's own zone data: VTIMEZONEs in calendar data
  // are often cut short, and ical.js keeps the first one it sees per name.
  if (tzid && tzid !== "floating" && isValidTimeZone(tzid)) return { dateTime: parseInZone(naive, tzid) };
  if (tzid && tzid !== "floating" && ICAL.TimezoneService.has(tzid)) return { dateTime: t.toJSDate() };
  // Floating times (and unknown zones) use the user's zone.
  return { dateTime: parseInZone(naive, userTz) };
}

function fmt(w: When, tz: string) {
  return "date" in w ? w.date : formatInZone(w.dateTime, tz);
}

function textProp(comp: ICAL.Component, name: string): string | null {
  const v = comp.getFirstPropertyValue(name);
  return typeof v === "string" && v ? v : null;
}

export type EventOut = {
  id: string;
  calendar: string;
  title: string;
  start: string;
  end: string;
  all_day: boolean;
  location: string | null;
  notes: string | null;
  recurring: boolean;
  /** How it repeats, e.g. "weekly on Mon, Wed" (recurring events only). */
  repeat?: string;
  attendees?: { email: string; name: string | null; status: string }[];
};

function attendeesOf(item: ICAL.Component) {
  const list = item.getAllProperties("attendee").map((p) => {
    const value = String(p.getFirstValue() ?? "");
    return {
      email: value.replace(/^mailto:/i, ""),
      name: (p.getParameter("cn") as string | undefined) ?? null,
      status: String(p.getParameter("partstat") ?? "NEEDS-ACTION").toLowerCase().replace("needs-action", "invited"),
    };
  });
  return list.length ? list : undefined;
}

function repeatText(comp: ICAL.Component, tz: string) {
  const r = comp.getFirstPropertyValue("rrule");
  return (r ? describeRepeat(String(r), tz) : null) ?? "repeats";
}

function eventOut(
  url: string,
  calendar: string,
  item: ICAL.Component,
  start: ICAL.Time,
  end: ICAL.Time,
  recurring: boolean,
  tz: string,
  master?: ICAL.Component,
): EventOut {
  const s = whenOf(start, tz);
  const e = whenOf(end, tz);
  return {
    id: url,
    calendar,
    title: textProp(item, "summary") ?? "(no title)",
    start: fmt(s, tz),
    // All-day DTEND is exclusive in iCalendar; report the inclusive last day.
    end: "date" in e ? addDays(e.date, -1) : fmt(e, tz),
    all_day: "date" in s,
    location: textProp(item, "location"),
    notes: textProp(item, "description"),
    recurring,
    ...(recurring ? { repeat: repeatText(master ?? item, tz) } : {}),
    attendees: attendeesOf(item),
  };
}

function instant(w: When) {
  return "date" in w ? Date.parse(`${w.date}T00:00:00Z`) : w.dateTime.getTime();
}

/** Expand one calendar object into the occurrences overlapping [from, to). */
function occurrences(data: string, url: string, calendar: string, from: Date, to: Date, tz: string): EventOut[] {
  const vcal = parseCalendar(data);
  const vevents = vcal.getAllSubcomponents("vevent");
  const master = vevents.find((v) => !v.hasProperty("recurrence-id"));
  if (!master) return [];
  const event = new ICAL.Event(master);
  for (const ex of vevents) if (ex !== master) event.relateException(ex);

  const overlaps = (s: ICAL.Time, e: ICAL.Time) =>
    instant(whenOf(s, tz)) < to.getTime() && instant(whenOf(e, tz)) > from.getTime();

  if (!event.isRecurring()) {
    const end = event.endDate ?? event.startDate;
    return overlaps(event.startDate, end) ? [eventOut(url, calendar, master, event.startDate, end, false, tz)] : [];
  }

  const out: EventOut[] = [];
  const it = event.iterator();
  for (let next = it.next(), guard = 0; next && guard < 2000; next = it.next(), guard++) {
    const d = event.getOccurrenceDetails(next);
    if (instant(whenOf(d.startDate, tz)) >= to.getTime()) break;
    if (overlaps(d.startDate, d.endDate)) {
      out.push(eventOut(url, calendar, d.item.component, d.startDate, d.endDate, true, tz, master));
    }
  }
  return out;
}

const zones = new Map<string, ICAL.Timezone>();

/** Zone for writing local times in `tz`. Not added to ICAL.TimezoneService, which every user shares. */
function icalZone(tz: string, year: number) {
  const key = `${tz}|${year}`;
  let zone = zones.get(key);
  if (!zone) {
    zone = new ICAL.Timezone({ component: ICAL.Component.fromString(buildVTimezone(tz, year)), tzid: tz });
    zones.set(key, zone);
  }
  return zone;
}

/**
 * An instant as local wall time in `zone` (written as DTSTART;TZID=zone:...), so
 * repeat rules (weekdays, day of month) and DST follow that zone's dates, not UTC's.
 */
function timeIn(at: Date, zone: string): ICAL.Time {
  if (isUtc(zone)) return ICAL.Time.fromJSDate(at, true);
  const local = formatInZone(at, zone);
  const [y, mo, d, h, mi, sec] = local.slice(0, 19).split(/[-T:]/).map(Number);
  return ICAL.Time.fromData({ year: y, month: mo, day: d, hour: h, minute: mi, second: sec, isDate: false }, icalZone(zone, y));
}

/** `value` (read in `tz`) as an all-day DATE, or a date-time in `zone`. */
function toIcalTime(value: string, tz: string, allDay: boolean, zone = tz): ICAL.Time {
  if (allDay) return ICAL.Time.fromDateString(isDateOnly(value) ? value : dateInZone(parseInZone(value, tz), tz));
  return timeIn(parseInZone(value, tz), zone);
}

/** Default end: the next day for all-day events, one hour later (in real time) otherwise. */
function endAfter(start: ICAL.Time, tz: string): ICAL.Time {
  if (start.isDate) {
    const end = start.clone();
    end.adjust(1, 0, 0, 0);
    return end;
  }
  const w = whenOf(start, tz) as { dateTime: Date };
  const zone = tzidOf(start);
  return timeIn(new Date(w.dateTime.getTime() + 3600000), zone && isValidTimeZone(zone) ? zone : "UTC");
}

function setTime(comp: ICAL.Component, name: "dtstart" | "dtend", t: ICAL.Time) {
  comp.removeAllProperties(name);
  const prop = comp.addPropertyWithValue(name, t);
  // addPropertyWithValue doesn't write the TZID; UTC and floating times have none.
  const tzid = tzidOf(t);
  if (!t.isDate && tzid && tzid !== "floating" && !isUtc(tzid)) prop.setParameter("tzid", tzid);
}

/**
 * Add a VTIMEZONE for every IANA TZID the events use that the calendar data
 * doesn't define yet (RFC 5545 requires one per TZID), keeping VTIMEZONEs first.
 * Reads the raw values, so it also works on freshly parsed data before ical.js
 * resolves any times.
 */
function addMissingTimezones(vcal: ICAL.Component) {
  const defined = new Set(vcal.getAllSubcomponents("vtimezone").map((z) => String(z.getFirstPropertyValue("tzid"))));
  const needed = new Map<string, number>(); // TZID -> earliest year used
  for (const ev of vcal.getAllSubcomponents("vevent")) {
    for (const name of ["dtstart", "dtend", "recurrence-id", "exdate", "rdate"]) {
      for (const prop of ev.getAllProperties(name)) {
        const tzid = prop.getParameter("tzid");
        if (typeof tzid !== "string" || defined.has(tzid) || !isValidTimeZone(tzid)) continue;
        const year = Number(String(prop.jCal[3] ?? "").slice(0, 4)) || new Date().getUTCFullYear();
        needed.set(tzid, Math.min(year, needed.get(tzid) ?? year));
      }
    }
  }
  if (!needed.size) return;
  const others = vcal.getAllSubcomponents().filter((c) => c.name !== "vtimezone");
  for (const c of others) vcal.removeSubcomponent(c);
  for (const [tzid, year] of needed) vcal.addSubcomponent(ICAL.Component.fromString(buildVTimezone(tzid, year)));
  for (const c of others) vcal.addSubcomponent(c);
}

function setText(comp: ICAL.Component, name: string, value: string | undefined) {
  if (value === undefined) return;
  comp.removeAllProperties(name);
  if (value !== "") comp.addPropertyWithValue(name, value);
}

/** Replace the guest list; keeps each existing guest's reply status. */
function setAttendees(comp: ICAL.Component, organizer: string, attendees: Attendee[] | undefined) {
  if (attendees === undefined) return;
  const previous = new Map(
    comp.getAllProperties("attendee").map((p) => [String(p.getFirstValue()).replace(/^mailto:/i, "").toLowerCase(), p]),
  );
  comp.removeAllProperties("attendee");
  if (!attendees.length) {
    comp.removeAllProperties("organizer");
    return;
  }
  if (!comp.hasProperty("organizer")) {
    const org = comp.addPropertyWithValue("organizer", `mailto:${organizer}`);
    org.setParameter("cn", organizer);
  }
  for (const a of attendees) {
    const email = a.email.trim();
    const old = previous.get(email.toLowerCase());
    if (old) {
      comp.addProperty(old);
      continue;
    }
    const prop = comp.addPropertyWithValue("attendee", `mailto:${email}`);
    if (a.name) prop.setParameter("cn", a.name);
    prop.setParameter("role", "REQ-PARTICIPANT");
    prop.setParameter("partstat", "NEEDS-ACTION");
    prop.setParameter("rsvp", "TRUE");
  }
}

/** Set (or with null, remove) the repeat rule. */
function setRepeat(comp: ICAL.Component, repeat: Repeat | null | undefined, allDay: boolean, tz: string) {
  if (repeat === undefined) return;
  comp.removeAllProperties("rrule");
  if (repeat === null) {
    comp.removeAllProperties("rdate");
    comp.removeAllProperties("exdate");
    return;
  }
  // UNTIL is a DATE for all-day events and the end of that day (as UTC) for timed ones.
  const rrule = toRRule(repeat, (date) =>
    allDay
      ? date.replace(/-/g, "")
      : parseInZone(`${date}T23:59:59`, tz).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, ""),
  );
  comp.addPropertyWithValue("rrule", ICAL.Recur.fromString(rrule));
}

function touch(comp: ICAL.Component) {
  const now = ICAL.Time.fromJSDate(new Date(), true);
  for (const name of ["dtstamp", "last-modified"]) {
    comp.removeAllProperties(name);
    comp.addPropertyWithValue(name, now);
  }
}

// ------------------------------------------------------------------ actions

export type CalendarContext = { creds: ICloudCredentials; timeZone: string };

function findCalendar(s: Session, name?: string) {
  if (!s.calendars.length) throw new Error("No iCloud calendars found for this Apple ID.");
  if (!name) {
    // iCloud lists calendars in no useful order; prefer the usual default names.
    const preferred = ["calendar", "home", "personal"];
    return (
      preferred.map((n) => s.calendars.find((c) => calendarName(c).toLowerCase() === n)).find(Boolean) ??
      s.calendars[0]
    );
  }
  const hit = s.calendars.find((c) => calendarName(c).toLowerCase() === name.trim().toLowerCase());
  if (!hit) throw new Error(`No calendar named "${name}". Available: ${s.calendars.map(calendarName).join(", ")}`);
  return hit;
}

function calendarForUrl(s: Session, url: string) {
  const cal = s.calendars
    .filter((c) => url.startsWith(c.url))
    .sort((a, b) => b.url.length - a.url.length)[0];
  if (!cal) throw new Error("That event id doesn't belong to any of your iCloud calendars.");
  return cal;
}

async function loadObject(s: Session, id: string) {
  const cal = calendarForUrl(s, id);
  let obj;
  try {
    [obj] = await s.client.fetchCalendarObjects({ calendar: cal, objectUrls: [id] });
  } catch (err) {
    if (/\b404\b/.test(String((err as Error).message))) throw new Error(`No event with id ${id}. It may have been deleted.`);
    throw err;
  }
  if (!obj?.data) throw new Error(`No event with id ${id}. It may have been deleted.`);
  const vcal = parseCalendar(obj.data);
  const master = vcal.getAllSubcomponents("vevent").find((v) => !v.hasProperty("recurrence-id"));
  if (!master) throw new Error("That calendar item isn't an event.");
  return { cal, obj, vcal, master };
}

function summarize(url: string, cal: DAVCalendar, master: ICAL.Component, tz: string): EventOut {
  const e = new ICAL.Event(master);
  return eventOut(url, calendarName(cal), master, e.startDate, e.endDate ?? e.startDate, e.isRecurring(), tz);
}

async function ensureOk(res: Response, what: string) {
  if (res.status === 401 || res.status === 403) throw new ICloudAuthError();
  if (res.status === 412) throw new Error(`The event changed on another device while ${what}. Please try again.`);
  if (!res.ok) throw new Error(`iCloud returned HTTP ${res.status} while ${what}.`);
}

export const icloudCalendar = {
  async list_calendars(ctx: CalendarContext) {
    const s = await connect(ctx.creds);
    return s.calendars.map((c) => ({ name: calendarName(c), color: c.calendarColor ?? null, writable: true }));
  },

  async list_events(
    ctx: CalendarContext,
    p: { start: string; end: string; calendar?: string; query?: string; limit?: number },
  ) {
    const tz = ctx.timeZone;
    const from = parseInZone(p.start, tz);
    const to = parseInZone(p.end, tz);
    if (!(to > from)) throw new Error("end must be after start");
    const s = await connect(ctx.creds);
    const cals = p.calendar ? [findCalendar(s, p.calendar)] : s.calendars;
    const q = p.query?.toLowerCase();

    const perCal = await Promise.all(
      cals.map(async (cal) => {
        const objects = await s.client.fetchCalendarObjects({
          calendar: cal,
          timeRange: { start: from.toISOString(), end: to.toISOString() },
        });
        return objects.flatMap((o) => {
          try {
            return o.data ? occurrences(o.data, o.url, calendarName(cal), from, to, tz) : [];
          } catch {
            return []; // skip unparsable objects rather than failing the whole list
          }
        });
      }),
    );

    const events = perCal
      .flat()
      .filter((e) => !q || [e.title, e.location, e.notes].some((f) => f?.toLowerCase().includes(q)))
      .sort((a, b) => instantOf(a, tz) - instantOf(b, tz));
    const limit = p.limit ?? 100;
    return { time_zone: tz, count: events.length, truncated: events.length > limit, events: events.slice(0, limit) };
  },

  async create_event(
    ctx: CalendarContext,
    p: {
      title: string;
      start: string;
      end?: string;
      all_day?: boolean;
      calendar?: string;
      location?: string;
      notes?: string;
      url?: string;
      alert_minutes_before?: number;
      attendees?: Attendee[];
      repeat?: Repeat;
    },
  ) {
    const tz = ctx.timeZone;
    const allDay = p.all_day ?? (isDateOnly(p.start) && (!p.end || isDateOnly(p.end)));
    // Timed events are stored in the user's zone, not UTC, so "Mon–Fri at 7 PM" repeats on local weekdays.
    const start = toIcalTime(p.start, tz, allDay);
    let end: ICAL.Time;
    if (p.end) {
      end = toIcalTime(p.end, tz, allDay);
      // Users give an inclusive last day for all-day events; DTEND is exclusive.
      if (allDay) end.adjust(1, 0, 0, 0);
    } else {
      end = endAfter(start, tz);
    }
    if (end.compare(start) <= 0) throw new Error("end must be after start");

    const uid = crypto.randomUUID().toUpperCase();
    const vcal = new ICAL.Component("vcalendar");
    vcal.addPropertyWithValue("version", "2.0");
    vcal.addPropertyWithValue("prodid", PRODID);
    const vevent = new ICAL.Component("vevent");
    vevent.addPropertyWithValue("uid", uid);
    touch(vevent);
    setTime(vevent, "dtstart", start);
    setTime(vevent, "dtend", end);
    setText(vevent, "summary", p.title);
    setText(vevent, "location", p.location);
    setText(vevent, "description", p.notes);
    setText(vevent, "url", p.url);
    setAttendees(vevent, ctx.creds.appleId, p.attendees);
    setRepeat(vevent, p.repeat, allDay, tz);
    if (typeof p.alert_minutes_before === "number") {
      const alarm = new ICAL.Component("valarm");
      alarm.addPropertyWithValue("action", "DISPLAY");
      alarm.addPropertyWithValue("description", p.title);
      alarm.addPropertyWithValue("trigger", ICAL.Duration.fromSeconds(-60 * p.alert_minutes_before));
      vevent.addSubcomponent(alarm);
    }
    vcal.addSubcomponent(vevent);
    addMissingTimezones(vcal);

    const s = await connect(ctx.creds);
    const cal = findCalendar(s, p.calendar);
    const filename = `${uid}.ics`;
    await ensureOk(
      await s.client.createCalendarObject({ calendar: cal, iCalString: vcal.toString(), filename }),
      "creating the event",
    );
    const url = new URL(filename, cal.url.endsWith("/") ? cal.url : `${cal.url}/`).toString();
    return withUndo({ created: summarize(url, cal, vevent, tz) }, { kind: "delete", url });
  },

  async update_event(
    ctx: CalendarContext,
    p: {
      id: string;
      title?: string;
      start?: string;
      end?: string;
      all_day?: boolean;
      location?: string;
      notes?: string;
      url?: string;
      attendees?: Attendee[];
      repeat?: Repeat | null;
    },
  ) {
    const tz = ctx.timeZone;
    const s = await connect(ctx.creds);
    const { cal, obj, vcal, master } = await loadObject(s, p.id);
    const before = obj.data as string;
    const event = new ICAL.Event(master);
    const wasAllDay = event.startDate.isDate;
    const allDay = p.all_day ?? (p.start ? isDateOnly(p.start) || (wasAllDay && !p.start.includes("T")) : wasAllDay);
    // New times go in the event's own zone, or the user's when it has none or is in UTC.
    const startTzid = wasAllDay ? undefined : tzidOf(event.startDate);
    const zone = startTzid && !isUtc(startTzid) && isValidTimeZone(startTzid) ? startTzid : tz;
    const timesChange = p.start !== undefined || p.end !== undefined || p.all_day !== undefined;
    // Series stored in UTC (as this connector used to write them) repeat on UTC dates, so
    // evening times landed a day early. Re-anchor them in the user's zone when their
    // times or repeat change; the moment stays the same.
    const toLocal = !wasAllDay && !allDay && isUtc(startTzid) && (timesChange || !!p.repeat);

    setText(master, "summary", p.title);
    setText(master, "location", p.location);
    setText(master, "description", p.notes);
    setText(master, "url", p.url);
    setAttendees(master, ctx.creds.appleId, p.attendees);

    if (timesChange || toLocal) {
      const oldDuration = event.duration;
      let newStart: ICAL.Time;
      if (p.start !== undefined) {
        newStart = toIcalTime(p.start, tz, allDay, zone);
      } else if (p.all_day !== undefined || toLocal) {
        // Same start re-expressed: switching between all-day and timed, or moving out of UTC.
        const w = whenOf(event.startDate, tz);
        newStart = toIcalTime("date" in w ? w.date : formatInZone(w.dateTime, tz), tz, allDay, zone);
      } else {
        newStart = event.startDate;
      }
      const oldEnd = event.endDate;
      setTime(master, "dtstart", newStart);
      let end: ICAL.Time | null;
      if (p.end !== undefined) {
        end = toIcalTime(p.end, tz, allDay, zone);
        if (allDay) end.adjust(1, 0, 0, 0);
      } else if (allDay !== wasAllDay) {
        end = endAfter(newStart, tz);
      } else if (toLocal && p.start === undefined) {
        // Only the zone changed: keep the end moment, in the start's zone (a DURATION needs nothing).
        end = master.hasProperty("dtend") ? timeIn((whenOf(oldEnd, tz) as { dateTime: Date }).dateTime, zone) : null;
      } else {
        end = newStart.clone();
        end.addDuration(oldDuration);
      }
      if (end) {
        if (end.compare(newStart) <= 0) throw new Error("end must be after start");
        master.removeAllProperties("duration");
        setTime(master, "dtend", end);
      }
    }

    if (p.repeat !== undefined) {
      const isAllDay = (master.getFirstPropertyValue("dtstart") as ICAL.Time).isDate;
      setRepeat(master, p.repeat, isAllDay, tz);
      // A one-off event has no per-occurrence exceptions.
      if (p.repeat === null) {
        for (const ex of vcal.getAllSubcomponents("vevent").filter((v) => v.hasProperty("recurrence-id"))) {
          vcal.removeSubcomponent(ex);
        }
      }
    }

    const seq = Number(master.getFirstPropertyValue("sequence") ?? 0);
    master.removeAllProperties("sequence");
    master.addPropertyWithValue("sequence", seq + 1);
    touch(master);
    addMissingTimezones(vcal);

    await ensureOk(
      await s.client.updateCalendarObject({ calendarObject: { url: obj.url, etag: obj.etag, data: vcal.toString() } }),
      "saving the event",
    );
    return withUndo({ updated: summarize(obj.url, cal, master, tz) }, { kind: "restore", url: obj.url, data: before });
  },

  async delete_event(ctx: CalendarContext, p: { id: string }) {
    const s = await connect(ctx.creds);
    const { cal, obj, master } = await loadObject(s, p.id);
    const summary = summarize(obj.url, cal, master, ctx.timeZone);
    await ensureOk(await s.client.deleteCalendarObject({ calendarObject: { url: obj.url, etag: obj.etag } }), "deleting the event");
    const filename = decodeURIComponent(obj.url.split("/").filter(Boolean).pop() ?? `${crypto.randomUUID()}.ics`);
    return withUndo({ deleted: summary }, { kind: "recreate", calendar_url: cal.url, filename, data: obj.data as string });
  },

  /** Reverse an earlier change using the data saved in the activity log. */
  async undo(ctx: CalendarContext, u: CalendarUndo) {
    const s = await connect(ctx.creds);
    if (u.kind === "delete") {
      let loaded;
      try {
        loaded = await loadObject(s, u.url);
      } catch {
        return { undone: "The event was already gone." };
      }
      const summary = summarize(loaded.obj.url, loaded.cal, loaded.master, ctx.timeZone);
      await ensureOk(
        await s.client.deleteCalendarObject({ calendarObject: { url: loaded.obj.url, etag: loaded.obj.etag } }),
        "removing the event",
      );
      return { undone: `Removed "${summary.title}".` };
    }

    if (u.kind === "restore") {
      const current = await loadObject(s, u.url);
      const vcal = parseCalendar(u.data);
      const master = vcal.getAllSubcomponents("vevent").find((v) => !v.hasProperty("recurrence-id"));
      if (!master) throw new Error("The saved version of this event is unreadable.");
      // Put the old details back as a newer revision so other devices accept it.
      const seq = Number(current.master.getFirstPropertyValue("sequence") ?? 0);
      master.removeAllProperties("sequence");
      master.addPropertyWithValue("sequence", seq + 1);
      touch(master);
      await ensureOk(
        await s.client.updateCalendarObject({
          calendarObject: { url: current.obj.url, etag: current.obj.etag, data: vcal.toString() },
        }),
        "restoring the event",
      );
      return { undone: `Restored "${summarize(current.obj.url, current.cal, master, ctx.timeZone).title}" to how it was.` };
    }

    const cal = s.calendars.find((c) => c.url === u.calendar_url);
    if (!cal) throw new Error("The calendar this event was in no longer exists.");
    await ensureOk(
      await s.client.createCalendarObject({ calendar: cal, iCalString: u.data, filename: u.filename }),
      "restoring the event",
    );
    const vcal = ICAL.Component.fromString(u.data);
    const title = vcal.getFirstSubcomponent("vevent")?.getFirstPropertyValue("summary");
    return { undone: `Brought back "${typeof title === "string" ? title : "the event"}".` };
  },
};

function instantOf(e: EventOut, tz: string) {
  return e.all_day ? parseInZone(e.start, tz).getTime() : Date.parse(e.start);
}
