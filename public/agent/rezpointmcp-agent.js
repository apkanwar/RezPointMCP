// RezPointMCP agent: runs on the user's Mac (osascript -l JavaScript), polls the
// RezPointMCP site for queued commands and executes Calendar / Reminders / Notes
// actions. It never talks to the database directly.
//
// Config: ~/Library/Application Support/RezPointMCP/config.json
//   { "server_url", "agent_token", "poll_seconds" }

ObjC.import("Foundation");

const AGENT_VERSION = "0.6.2";
const sys = Application.currentApplication();
sys.includeStandardAdditions = true;

const HOME = ObjC.unwrap($.NSHomeDirectory());
const DIR = HOME + "/Library/Application Support/RezPointMCP";
const CONFIG_PATH = DIR + "/config.json";
const BODY_PATH = DIR + "/.request.json";
const HEADERS_PATH = DIR + "/.request-headers";
const LOG_PATH = DIR + "/agent.log";
// Installed helpers run inside "RezPoint Helper.app" (see install.sh) so macOS
// can grant them Reminders access; older installs ran under plain osascript.
const IN_APP = /\.app\/Contents\/MacOS\//.test(String(ObjC.unwrap($.NSBundle.mainBundle.executablePath) || ""));

// ------------------------------------------------------------------ helpers

function log(...parts) {
  const line = new Date().toISOString() + " " + parts.join(" ");
  if (!IN_APP) return console.log(line); // launchd sends osascript's output to agent.log
  try {
    const fm = $.NSFileManager.defaultManager;
    if (!fm.fileExistsAtPath(LOG_PATH)) fm.createFileAtPathContentsAttributes(LOG_PATH, $(), $());
    const h = $.NSFileHandle.fileHandleForWritingAtPath(LOG_PATH);
    if (h.isNil()) return;
    h.seekToEndOfFile;
    h.writeData($(line + "\n").dataUsingEncoding($.NSUTF8StringEncoding));
    h.closeFile;
  } catch (e) {
    // Logging must never stop the helper.
  }
}

function readFile(path) {
  const s = $.NSString.stringWithContentsOfFileEncodingError(path, $.NSUTF8StringEncoding, null);
  return s.isNil() ? null : ObjC.unwrap(s);
}

function writeFile(path, text) {
  $(text).writeToFileAtomicallyEncodingError(path, true, $.NSUTF8StringEncoding, null);
}

function shq(s) {
  return "'" + String(s).replace(/'/g, "'\\''") + "'";
}

function sh(cmd) {
  return sys.doShellScript(cmd, { alteringLineEndings: false });
}

function safe(fn, fallback = null) {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch (e) {
    return fallback;
  }
}

function fail(message) {
  throw new Error(message);
}

// Writes a file only the user can read (it holds the agent token).
function writePrivate(path, text) {
  writeFile(path, text);
  sh("chmod 600 " + shq(path));
}

// POST to the site's agent API (/api/agent/<path>) with the agent token as a
// bearer token. The token is passed to curl in a file, not on the command line.
function api(cfg, path, args) {
  writePrivate(BODY_PATH, JSON.stringify(args));
  const out = sh(
    "curl -sS -m 30 -X POST " +
      shq(cfg.server_url.replace(/\/$/, "") + "/api/agent/" + path) +
      " -H @" + shq(HEADERS_PATH) +
      " -H 'content-type: application/json'" +
      " --data-binary @" + shq(BODY_PATH) +
      " -w '\\n%{http_code}'",
  );
  const nl = out.lastIndexOf("\n");
  const status = parseInt(out.slice(nl + 1), 10);
  const body = out.slice(0, nl);
  const json = safe(() => (body ? JSON.parse(body) : null));
  if (!(status >= 200 && status < 300)) {
    throw new Error(path + " failed (" + status + "): " + (json && json.error ? json.error : body.slice(0, 200)));
  }
  return json;
}

function timeZone() {
  const tz = safe(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  if (tz) return tz;
  const link = safe(() => sh("readlink /etc/localtime"), "");
  const i = link.indexOf("zoneinfo/");
  return i >= 0 ? link.slice(i + 9).trim() : null;
}

function agentInfo() {
  return {
    version: AGENT_VERSION,
    timeZone: timeZone(),
    utcOffsetMinutes: -new Date().getTimezoneOffset(),
    computer: safe(() => sh("scutil --get ComputerName").trim()),
    macos: safe(() => sh("sw_vers -productVersion").trim()),
  };
}

// Dates ----------------------------------------------------------------------

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

function isDateOnly(s) {
  return typeof s === "string" && DATE_ONLY.test(s);
}

function parseDate(s, field) {
  if (s === undefined || s === null) return null;
  const m = DATE_ONLY.exec(s);
  // Date-only strings are UTC per the JS spec; treat them as local midnight.
  const d = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(s);
  if (isNaN(d.getTime())) fail("Invalid date for " + (field || "date") + ": " + s);
  return d;
}

function iso(d) {
  if (!d || !(d instanceof Date) || isNaN(d.getTime())) return null;
  const p = (n) => String(n).padStart(2, "0");
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? "+" : "-";
  const a = Math.abs(off);
  return (
    d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) +
    "T" + p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds()) +
    sign + p(Math.floor(a / 60)) + ":" + p(a % 60)
  );
}

// Repeats ---------------------------------------------------------------------
// p.repeat is { frequency, interval?, weekdays?, month_day?, until?, count? }.

const BYDAY = { sun: "SU", mon: "MO", tue: "TU", wed: "WE", thu: "TH", fri: "FR", sat: "SA" };
const WEEKDAY_NUM = { sun: 1, mon: 2, tue: 3, wed: 4, thu: 5, fri: 6, sat: 7 }; // EventKit numbering

function utcStamp(d) {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

// RRULE for Calendar's `recurrence` property (no "RRULE:" prefix).
function toRRule(r, allDay) {
  const parts = ["FREQ=" + r.frequency.toUpperCase()];
  if (r.interval && r.interval > 1) parts.push("INTERVAL=" + r.interval);
  if (r.weekdays && r.weekdays.length) parts.push("BYDAY=" + r.weekdays.map((d) => BYDAY[d]).join(","));
  if (r.month_day !== undefined && r.month_day !== null) parts.push("BYMONTHDAY=" + r.month_day);
  if (r.count) parts.push("COUNT=" + r.count);
  if (r.until) {
    const d = parseDate(r.until, "until");
    parts.push("UNTIL=" + (allDay ? r.until.replace(/-/g, "") : utcStamp(new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59))));
  }
  return parts.join(";");
}

// EventKit is only used for repeating reminders: Reminders' AppleScript can't set them.
// macOS only grants EventKit access to an app that says why it needs it, which is
// why the helper runs inside "RezPoint Helper.app".

const EK_REMINDER = 1; // EKEntityTypeReminder
const EK_STATUS = { 0: "not asked yet", 1: "restricted", 2: "denied", 3: "full access", 4: "write-only" };
let ekStore = null;
let ekAsked = false;

function nsDate(d) {
  return $.NSDate.dateWithTimeIntervalSince1970(d.getTime() / 1000);
}

function nsErrorText(ref) {
  const e = ref && ref[0];
  return e && !e.isNil() ? ObjC.unwrap(e.localizedDescription) : "unknown error";
}

function ekStatus() {
  return Number($.EKEventStore.authorizationStatusForEntityType(EK_REMINDER));
}

// Run the main run loop until done() or the timeout; EventKit callbacks need it.
function waitFor(done, seconds) {
  const until = Date.now() + seconds * 1000;
  while (!done() && Date.now() < until) {
    $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.25));
  }
  return done();
}

function eventStore() {
  if (ekStore) return ekStore;
  ObjC.import("EventKit");
  const store = $.EKEventStore.alloc.init;
  let status = ekStatus();
  log("EventKit reminders status:", status, "(" + (EK_STATUS[status] || "unknown") + ")", IN_APP ? "[RezPoint Helper.app]" : "[osascript]");
  if (status === 0 && !ekAsked) {
    ekAsked = true;
    let answered = false;
    let granted = false;
    let reqError = null;
    const cb = (ok, err) => {
      answered = true;
      granted = !!ok;
      reqError = err;
    };
    if (store.respondsToSelector("requestFullAccessToRemindersWithCompletion:")) store.requestFullAccessToRemindersWithCompletion(cb);
    else store.requestAccessToEntityTypeCompletion(EK_REMINDER, cb);
    waitFor(() => answered || ekStatus() !== 0, 120); // the callback may arrive on another thread
    status = ekStatus();
    const why = safe(() => (reqError && !reqError.isNil() ? ObjC.unwrap(reqError.localizedDescription) : ""), "");
    log("EventKit access request:", answered ? (granted ? "granted" : "not granted") : "no answer within 2 minutes",
      "- status now", status, why ? "- " + why : "");
  }
  if (status !== 3) {
    fail(
      "Repeating reminders need full access to Reminders, and macOS reports \"" + (EK_STATUS[status] || "unknown") +
      "\" (status " + status + "). " +
      (IN_APP
        ? "On the Mac, open System Settings > Privacy & Security > Reminders, turn on RezPoint Helper and choose Full Access, then try again."
        : "This Mac helper is out of date: reinstall it from the RezPoint dashboard (Setup > Reinstall or move to another Mac)."),
    );
  }
  ekStore = store;
  return store;
}

function ekCalendars(store) {
  const cals = store.calendarsForEntityType(EK_REMINDER);
  const out = [];
  for (let i = 0; i < cals.count; i++) out.push(cals.objectAtIndex(i));
  return out;
}

function ekCalendar(store, listName) {
  if (!listName) {
    const def = store.defaultCalendarForNewReminders;
    if (def && !def.isNil()) return def;
  }
  const cals = ekCalendars(store);
  const hit = listName ? cals.find((c) => eqName(ObjC.unwrap(c.title), listName)) : cals[0];
  if (!hit) fail("No reminders list named \"" + listName + "\"");
  return hit;
}

// Year/month/day, plus hour/minute unless it's a date-only due.
function dueComponents(due) {
  const d = parseDate(due, "due");
  const units = isDateOnly(due) ? 4 | 8 | 16 : 4 | 8 | 16 | 32 | 64;
  return $.NSCalendar.currentCalendar.componentsFromDate(units, nsDate(d));
}

function recurrenceRule(r) {
  const freq = { daily: 0, weekly: 1, monthly: 2, yearly: 3 }[r.frequency];
  const days = r.weekdays && r.weekdays.length
    ? $(r.weekdays.map((d) => $.EKRecurrenceDayOfWeek.dayOfWeek(WEEKDAY_NUM[d])))
    : $();
  const monthDays = r.month_day !== undefined && r.month_day !== null ? $([$.NSNumber.numberWithInt(r.month_day)]) : $();
  let end = $();
  if (r.count) end = $.EKRecurrenceEnd.recurrenceEndWithOccurrenceCount(r.count);
  else if (r.until) {
    const d = parseDate(r.until, "until");
    end = $.EKRecurrenceEnd.recurrenceEndWithEndDate(nsDate(new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59)));
  }
  return $.EKRecurrenceRule.alloc.initRecurrenceWithFrequencyIntervalDaysOfTheWeekDaysOfTheMonthMonthsOfTheYearWeeksOfTheYearDaysOfTheYearSetPositionsEnd(
    freq, r.interval || 1, days, monthDays, $(), $(), $(), $(), end,
  );
}

function ekSave(store, item, what) {
  const err = Ref();
  if (!store.saveReminderCommitError(item, true, err)) fail("Couldn't " + what + ": " + nsErrorText(err));
}

function ekRepeatText(item) {
  return safe(() => {
    const rules = item.recurrenceRules;
    if (!rules || rules.isNil() || !rules.count) return null;
    return String(ObjC.unwrap(rules.objectAtIndex(0).description)).replace(/^.*RRULE\s*/, "").trim() || "repeats";
  });
}

function ekId(item) {
  return "x-apple-reminder://" + ObjC.unwrap(item.calendarItemIdentifier);
}

// The AppleScript id is "x-apple-reminder://<calendarItemIdentifier>". If that
// lookup misses, fall back to the incomplete reminder with the same title.
function ekFindReminder(store, id, title, listName) {
  store.reset; // see changes AppleScript just made
  const uuid = String(id).replace(/^x-apple-reminder:\/\//, "");
  const item = store.calendarItemWithIdentifier(uuid);
  if (item && !item.isNil()) return item;

  let found = null;
  const pred = store.predicateForIncompleteRemindersWithDueDateStartingEndingCalendars($(), $(), $());
  store.fetchRemindersMatchingPredicateCompletion(pred, (items) => {
    found = [];
    if (items && !items.isNil()) for (let i = 0; i < items.count; i++) found.push(items.objectAtIndex(i));
  });
  if (!waitFor(() => found !== null, 20)) fail("Timed out looking up the reminder in EventKit");
  let hits = found.filter((r) => eqName(ObjC.unwrap(r.title), title));
  if (hits.length > 1 && listName) hits = hits.filter((r) => eqName(ObjC.unwrap(r.calendar.title), listName));
  log("EventKit lookup by id missed for", id, "- title matches:", hits.length);
  if (hits.length !== 1) {
    fail(hits.length ? "Several reminders are called \"" + title + "\"; rename one and try again" : "Couldn't find the reminder in EventKit (id " + id + ")");
  }
  return hits[0];
}

// Create a repeating reminder entirely in EventKit, then read it back the usual way.
function ekCreateReminder(p) {
  const store = eventStore();
  const item = $.EKReminder.reminderWithEventStore(store);
  item.title = $(p.title);
  item.calendar = ekCalendar(store, p.list ? ObjC.unwrap(findList(p.list).name()) : null);
  if (p.notes) item.notes = $(p.notes);
  if (p.priority) item.priority = PRIORITY_TO_NUM[p.priority];
  item.dueDateComponents = dueComponents(p.due);
  if (p.remind_at) item.addAlarm($.EKAlarm.alarmWithAbsoluteDate(nsDate(parseDate(p.remind_at, "remind_at"))));
  else if (!isDateOnly(p.due)) item.addAlarm($.EKAlarm.alarmWithAbsoluteDate(nsDate(parseDate(p.due, "due"))));
  item.addRecurrenceRule(recurrenceRule(p.repeat));
  ekSave(store, item, "save the repeating reminder");
  const id = ekId(item);
  log("EventKit created", id, ekRepeatText(item));

  // Reminders.app may take a moment to see it.
  let r = null;
  waitFor(() => {
    const c = Reminders.reminders.byId(id);
    if (safe(() => c.exists(), false)) r = c;
    return !!r;
  }, 5);
  if (r && p.flagged !== undefined) safe(() => (r.flagged = p.flagged));
  const out = r
    ? reminderJson(r)
    : { id, title: p.title, list: ObjC.unwrap(item.calendar.title), notes: p.notes || null, completed: false, due: p.due, priority: p.priority || "none", flagged: !!p.flagged };
  out.repeat = ekRepeatText(item);
  return out;
}

// repeat: object to set, null to stop repeating. Returns the new repeat text.
function ekSetRepeat(r, repeat) {
  const store = eventStore();
  const snap = reminderJson(r);
  const item = ekFindReminder(store, snap.id, snap.title, snap.list);
  if (repeat && (!item.dueDateComponents || item.dueDateComponents.isNil())) fail("A repeating reminder needs a due date");
  const rules = item.recurrenceRules;
  if (rules && !rules.isNil()) {
    const old = [];
    for (let i = 0; i < rules.count; i++) old.push(rules.objectAtIndex(i));
    old.forEach((rule) => item.removeRecurrenceRule(rule));
  }
  if (repeat) item.addRecurrenceRule(recurrenceRule(repeat));
  ekSave(store, item, repeat ? "set the repeat" : "stop the repeat");
  return repeat ? ekRepeatText(item) : null;
}

function matches(query, ...fields) {
  if (!query) return true;
  const q = String(query).toLowerCase();
  return fields.some((f) => f && String(f).toLowerCase().includes(q));
}

function eqName(a, b) {
  return String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
}

// ----------------------------------------------------------------- calendar

const Calendar = Application("Calendar");

function findCalendar(name) {
  const cals = Calendar.calendars();
  const hit = cals.find((c) => eqName(c.name(), name));
  if (!hit) fail("No calendar named \"" + name + "\". Available: " + cals.map((c) => c.name()).join(", "));
  return hit;
}

function defaultCalendar() {
  const hit = Calendar.calendars().find((c) => safe(() => c.writable(), false));
  if (!hit) fail("No writable calendar found");
  return hit;
}

function eventJson(ev, calName) {
  return {
    id: ev.uid(),
    calendar: calName || safe(() => ev.calendar().name()),
    title: ev.summary(),
    start: iso(ev.startDate()),
    end: iso(ev.endDate()),
    all_day: safe(() => ev.alldayEvent(), false),
    location: safe(() => ev.location()),
    notes: safe(() => ev.description()),
    url: safe(() => ev.url()),
    repeat: safe(() => ev.recurrence()) || null,
  };
}

function findEvent(id, calName) {
  const cals = calName ? [findCalendar(calName)] : Calendar.calendars();
  for (const cal of cals) {
    const hits = safe(() => cal.events.whose({ uid: id })(), []);
    if (hits.length) return { ev: hits[0], cal };
  }
  fail("No event with id " + id);
}

const calendarActions = {
  list_calendars() {
    return Calendar.calendars().map((c) => ({
      name: c.name(),
      writable: safe(() => c.writable(), null),
      description: safe(() => c.description()),
    }));
  },

  list_events(p) {
    const start = parseDate(p.start, "start");
    const end = parseDate(p.end, "end");
    const limit = p.limit || 100;
    const cals = p.calendar ? [findCalendar(p.calendar)] : Calendar.calendars();
    const events = [];
    for (const cal of cals) {
      const spec = cal.events.whose({
        _and: [{ startDate: { _greaterThanEquals: start } }, { startDate: { _lessThan: end } }],
      });
      // Bulk property reads: one Apple Event per property instead of per event.
      const ids = safe(() => spec.uid(), []);
      if (!ids.length) continue;
      const titles = spec.summary();
      const starts = spec.startDate();
      const ends = spec.endDate();
      const allDay = safe(() => spec.alldayEvent(), []);
      const locs = safe(() => spec.location(), []);
      const notes = safe(() => spec.description(), []);
      const calName = cal.name();
      for (let i = 0; i < ids.length; i++) {
        if (!matches(p.query, titles[i], locs[i], notes[i])) continue;
        events.push({
          id: ids[i],
          calendar: calName,
          title: titles[i],
          start: iso(starts[i]),
          end: iso(ends[i]),
          all_day: !!allDay[i],
          location: locs[i] || null,
          notes: notes[i] || null,
        });
      }
    }
    events.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
    return { count: events.length, truncated: events.length > limit, events: events.slice(0, limit) };
  },

  create_event(p) {
    const cal = p.calendar ? findCalendar(p.calendar) : defaultCalendar();
    const start = parseDate(p.start, "start");
    let end = p.end ? parseDate(p.end, "end") : null;
    const allDay = p.all_day === true || (p.all_day === undefined && isDateOnly(p.start) && !p.end);
    if (!end) end = new Date(start.getTime() + (allDay ? 24 * 3600e3 : 3600e3));
    if (end < start) fail("end must be after start");

    const props = { summary: p.title, startDate: start, endDate: end, alldayEvent: allDay };
    if (p.location) props.location = p.location;
    if (p.notes) props.description = p.notes;
    if (p.url) props.url = p.url;
    if (p.repeat) props.recurrence = toRRule(p.repeat, allDay);
    const ev = Calendar.Event(props);
    cal.events.push(ev);

    if (typeof p.alert_minutes_before === "number") {
      safe(() => ev.displayAlarms.push(Calendar.DisplayAlarm({ triggerInterval: -p.alert_minutes_before })));
    }
    return { created: eventJson(ev, cal.name()) };
  },

  update_event(p) {
    const { ev, cal } = findEvent(p.id, p.calendar);
    if (p.title !== undefined) ev.summary = p.title;
    if (p.all_day !== undefined) ev.alldayEvent = p.all_day;
    if (p.start !== undefined) {
      const oldStart = ev.startDate();
      const oldEnd = ev.endDate();
      const start = parseDate(p.start, "start");
      ev.startDate = start;
      // Keep the duration unless a new end is given.
      if (p.end === undefined) ev.endDate = new Date(start.getTime() + (oldEnd - oldStart));
    }
    if (p.end !== undefined) ev.endDate = parseDate(p.end, "end");
    if (p.location !== undefined) ev.location = p.location;
    if (p.notes !== undefined) ev.description = p.notes;
    if (p.url !== undefined) ev.url = p.url;
    if (p.repeat !== undefined) ev.recurrence = p.repeat ? toRRule(p.repeat, safe(() => ev.alldayEvent(), false)) : "";
    return { updated: eventJson(ev, cal.name()) };
  },

  delete_event(p) {
    const { ev, cal } = findEvent(p.id, p.calendar);
    const summary = eventJson(ev, cal.name());
    Calendar.delete(ev);
    return { deleted: summary };
  },
};

// ---------------------------------------------------------------- reminders

const Reminders = Application("Reminders");

const PRIORITY_TO_NUM = { none: 0, high: 1, medium: 5, low: 9 };
function priorityName(n) {
  if (!n) return "none";
  if (n <= 4) return "high";
  if (n === 5) return "medium";
  return "low";
}

function findList(name) {
  const lists = Reminders.lists();
  const hit = lists.find((l) => eqName(l.name(), name));
  if (!hit) fail("No reminders list named \"" + name + "\". Available: " + lists.map((l) => l.name()).join(", "));
  return hit;
}

function findReminder(id) {
  const r = Reminders.reminders.byId(id);
  if (!safe(() => r.exists(), false)) fail("No reminder with id " + id);
  return r;
}

function reminderJson(r) {
  const allDayDue = safe(() => r.alldayDueDate());
  const due = safe(() => r.dueDate());
  return {
    id: r.id(),
    title: r.name(),
    list: safe(() => r.container().name()),
    notes: safe(() => r.body()),
    completed: safe(() => r.completed(), false),
    due: allDayDue ? iso(allDayDue).slice(0, 10) : iso(due),
    remind_at: iso(safe(() => r.remindMeDate())),
    priority: priorityName(safe(() => r.priority(), 0)),
    flagged: safe(() => r.flagged(), false),
  };
}

function applyDue(r, due) {
  if (due === null) {
    safe(() => (r.dueDate = null));
    safe(() => (r.alldayDueDate = null));
  } else if (isDateOnly(due)) {
    r.alldayDueDate = parseDate(due, "due");
  } else {
    r.dueDate = parseDate(due, "due");
  }
}

const reminderActions = {
  list_lists() {
    return Reminders.lists().map((l) => ({
      name: l.name(),
      incomplete: safe(() => l.reminders.whose({ completed: false }).length, null),
    }));
  },

  list_reminders(p) {
    const limit = p.limit || 100;
    const lists = p.list ? [findList(p.list)] : Reminders.lists();
    const dueBefore = p.due_before ? parseDate(p.due_before, "due_before") : null;
    const out = [];
    for (const list of lists) {
      const spec = p.include_completed ? list.reminders : list.reminders.whose({ completed: false });
      const ids = safe(() => spec.id(), []);
      if (!ids.length) continue;
      const names = spec.name();
      const bodies = safe(() => spec.body(), []);
      const dues = safe(() => spec.dueDate(), []);
      const allDayDues = safe(() => spec.alldayDueDate(), []);
      const done = safe(() => spec.completed(), []);
      const prios = safe(() => spec.priority(), []);
      const flags = safe(() => spec.flagged(), []);
      const listName = list.name();
      for (let i = 0; i < ids.length; i++) {
        const dueDate = allDayDues[i] || dues[i] || null;
        if (dueBefore && !(dueDate && dueDate < dueBefore)) continue;
        if (!matches(p.query, names[i], bodies[i])) continue;
        out.push({
          id: ids[i],
          title: names[i],
          list: listName,
          notes: bodies[i] || null,
          completed: !!done[i],
          due: allDayDues[i] ? iso(allDayDues[i]).slice(0, 10) : iso(dues[i]),
          priority: priorityName(prios[i]),
          flagged: !!flags[i],
        });
      }
    }
    // Soonest due first, undated last.
    out.sort((a, b) => (a.due || "￿").localeCompare(b.due || "￿"));
    return { count: out.length, truncated: out.length > limit, reminders: out.slice(0, limit) };
  },

  create_reminder(p) {
    if (p.repeat) {
      if (!p.due) fail("A repeating reminder needs a due date");
      return { created: ekCreateReminder(p) };
    }
    const list = p.list ? findList(p.list) : safe(() => Reminders.defaultList()) || Reminders.lists()[0];
    const props = { name: p.title };
    if (p.notes) props.body = p.notes;
    if (p.priority) props.priority = PRIORITY_TO_NUM[p.priority];
    if (p.flagged !== undefined) props.flagged = p.flagged;
    const r = Reminders.Reminder(props);
    list.reminders.push(r);
    if (p.due) applyDue(r, p.due);
    if (p.remind_at) r.remindMeDate = parseDate(p.remind_at, "remind_at");
    return { created: reminderJson(r) };
  },

  update_reminder(p) {
    let r = findReminder(p.id);
    if (p.title !== undefined) r.name = p.title;
    if (p.notes !== undefined) r.body = p.notes;
    if (p.due !== undefined) applyDue(r, p.due);
    if (p.priority !== undefined) r.priority = PRIORITY_TO_NUM[p.priority];
    if (p.flagged !== undefined) r.flagged = p.flagged;
    if (p.completed !== undefined) r.completed = p.completed;
    let repeatText;
    if (p.repeat !== undefined) {
      if (p.repeat && !safe(() => r.alldayDueDate()) && !safe(() => r.dueDate())) fail("A repeating reminder needs a due date");
      repeatText = ekSetRepeat(r, p.repeat);
    }
    if (p.list !== undefined) {
      const target = findList(p.list);
      try {
        Reminders.move(r, { to: target });
      } catch (e) {
        // Fallback: recreate in the target list and remove the original.
        const snapshot = reminderJson(r);
        const copy = Reminders.Reminder({ name: snapshot.title, body: snapshot.notes || "" });
        target.reminders.push(copy);
        const due = safe(() => r.alldayDueDate()) || safe(() => r.dueDate());
        if (due) applyDue(copy, snapshot.due);
        safe(() => (copy.priority = r.priority()));
        safe(() => (copy.flagged = r.flagged()));
        Reminders.delete(r);
        r = copy;
      }
    }
    const out = reminderJson(r);
    if (p.repeat !== undefined) out.repeat = repeatText;
    return { updated: out };
  },

  delete_reminder(p) {
    const r = findReminder(p.id);
    const summary = reminderJson(r);
    Reminders.delete(r);
    return { deleted: summary };
  },
};

// -------------------------------------------------------------------- notes

const Notes = Application("Notes");

function allFolders() {
  const out = [];
  const walk = (folders, account, prefix) => {
    for (const f of folders) {
      const name = f.name();
      out.push({ folder: f, name, path: prefix ? prefix + "/" + name : name, account });
      walk(safe(() => f.folders(), []), account, prefix ? prefix + "/" + name : name);
    }
  };
  for (const acct of Notes.accounts()) walk(acct.folders(), acct.name(), "");
  return out;
}

function findFolder(name) {
  const folders = allFolders();
  const hit = folders.find((f) => eqName(f.path, name)) || folders.find((f) => eqName(f.name, name));
  if (!hit) fail("No notes folder named \"" + name + "\". Available: " + folders.map((f) => f.path).join(", "));
  return hit.folder;
}

function defaultFolder() {
  return safe(() => Notes.defaultAccount().defaultFolder()) || Notes.folders()[0];
}

function findNote(id) {
  const n = Notes.notes.byId(id);
  if (!safe(() => n.exists(), false)) fail("No note with id " + id);
  return n;
}

function escapeHtml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// Note text is plain text with "# " headings, "- "/"* " bullets and
// "- [ ] "/"- [x] " checklist items.
const HEADING = /^#{1,3}\s+(.*)$/;
const BULLET = /^\s*[-*]\s+(.*)$/;
const CHECK_ITEM = /^\s*[-*]\s+\[([ xX]?)\]\s+(.*)$/;

function hasChecklist(text) {
  return String(text || "").split(/\r?\n/).some((line) => CHECK_ITEM.test(line));
}

// That text as HTML for a note's body. AppleScript can't make checklists, so their items become bullets.
function textToHtml(text) {
  if (!text) return "";
  const out = [];
  let inList = false;
  for (const raw of String(text).split(/\r?\n/)) {
    const item = CHECK_ITEM.exec(raw);
    const bullet = BULLET.exec(raw);
    if (bullet) {
      if (!inList) out.push("<ul>");
      inList = true;
      out.push("<li>" + escapeHtml(item ? item[2] : bullet[1]) + "</li>");
      continue;
    }
    if (inList) out.push("</ul>");
    inList = false;
    const heading = HEADING.exec(raw);
    if (heading) out.push("<div><b>" + escapeHtml(heading[1]) + "</b></div>");
    else if (raw.trim() === "") out.push("<div><br></div>");
    else out.push("<div>" + escapeHtml(raw) + "</div>");
  }
  if (inList) out.push("</ul>");
  return out.join("");
}

// Text with everything escaped that Markdown would treat as formatting, so it shows up as
// written. Web addresses aren't: Notes makes them links as they are, backslashes included.
function escapeMarkdown(s) {
  return s.trim()
    .replace(/((?:https?:\/\/|www\.)[^\s<>]+)|[\\`*_[\]<>&#~|]/g, (m, link) => link || "\\" + m)
    .replace(/^([-+=]|\d+(?=[.)]))/, (m) => (/\d/.test(m) ? m + "\\" : "\\" + m));
}

// That text as Markdown for the checklist shortcut.
function textToMarkdown(text) {
  const out = [];
  let inList = false;
  for (const raw of String(text).split(/\r?\n/)) {
    const item = CHECK_ITEM.exec(raw);
    const bullet = BULLET.exec(raw);
    const heading = HEADING.exec(raw);
    if (bullet) {
      const indent = inList ? /^\s*/.exec(raw)[0].replace(/\t/g, "    ") : "";
      const box = item ? (/x/i.test(item[1]) ? "[x] " : "[ ] ") : "";
      out.push(indent + "- " + box + escapeMarkdown(item ? item[2] : bullet[1]));
    } else {
      // Without a blank line, text right after a list would join its last item.
      if (inList && !heading && raw.trim()) out.push("");
      out.push(heading ? "## " + escapeMarkdown(heading[1]) : escapeMarkdown(raw));
    }
    inList = !!bullet;
  }
  return out.join("\n");
}

function noteHtml(title, body) {
  return "<div><h1>" + escapeHtml(title) + "</h1></div>" + textToHtml(body);
}

function noteSummary(n, withSnippet) {
  const locked = safe(() => n.passwordProtected(), false);
  const summary = {
    id: n.id(),
    title: n.name(),
    folder: safe(() => n.container().name()),
    modified: iso(safe(() => n.modificationDate())),
    locked,
  };
  if (withSnippet && !locked) {
    const text = safe(() => n.plaintext(), "") || "";
    summary.snippet = text.slice(0, 200);
  }
  return summary;
}

// Checklists ------------------------------------------------------------------
// AppleScript can't make checklists, and changing a note's body through it turns
// the ones it has into bullets. Notes' Shortcuts actions can make them, so they go
// through "RezPoint Checklist", a shortcut the user adds during setup. See
// scripts/build-checklist-shortcut.mjs for what it reads and returns.

const CHECKLIST_IN = DIR + "/.checklist-request.json";
const CHECKLIST_OUT = DIR + "/.checklist-result";
const CHECKLIST_KNOWN = DIR + "/checklists.json";
const TOO_SLOW = 'the "RezPoint Checklist" shortcut took too long. If the Mac asks to allow it, click Always Allow and try again.';
const NOTES_ACTIONS = "/System/Applications/Notes.app/Contents/Resources/Metadata.appintents/extract.actionsdata";

// unsupported: this macOS can't do it. missing: the shortcut hasn't been added.
// asking: added, and macOS is about to ask the user to allow it. blocked: that
// didn't work out. ready: it works.
const checklists = { state: "missing", id: null, error: null, copies: [], tries: 0 };
// Kept across restarts: the copy of the shortcut that last worked, and the ones that were there.
let known = { ready: null, seen: [] };

function setChecklists(state, error) {
  if (state !== checklists.state) log("checklists:", state, error || "");
  if (state === "ready" || state === "blocked") {
    known = { ready: state === "ready" ? checklists.id : null, seen: checklists.copies };
    writeFile(CHECKLIST_KNOWN, JSON.stringify(known));
  }
  checklists.state = state;
  checklists.error = error || null;
}

// Notices when the shortcut is added, added again or removed. A copy that's new is
// always tried. With several, that's the newest, which is listed first and has the
// plain name ("RezPoint Checklist 2" is an older one).
function checkChecklists() {
  const list = safe(() => sh("/usr/bin/shortcuts list --show-identifiers"));
  if (list === null) return;
  const plain = [];
  const numbered = [];
  for (const line of list.split("\n")) {
    const m = /^RezPoint Checklist([ -]\(?\d+\)?)? \(([0-9A-F-]{36})\)$/i.exec(line);
    if (m) (m[1] ? numbered : plain).push(m[2]);
  }
  const ids = plain.concat(numbered);
  const added = ids.find((x) => !known.seen.includes(x));
  const id = added || ids.find((x) => x === known.ready) || ids[0] || null;
  if (id === checklists.id) return;
  Object.assign(checklists, { id, copies: ids, tries: 0 });
  setChecklists(!id ? "missing" : added ? "asking" : id === known.ready ? "ready" : "blocked");
}

// Runs the shortcut on one note: adds Markdown to the end of it, or without any,
// returns the note as Markdown.
function runChecklistShortcut(n, markdown, seconds) {
  if (checklists.state === "unsupported") fail("Notes on this Mac can't make checklists until macOS is updated.");
  if (!checklists.id) fail('the "RezPoint Checklist" shortcut isn\'t on this Mac. It can be added from Setup on the RezPoint dashboard.');
  const created = n.creationDate().getTime();
  const at = (ms) => new Date(created + ms).toISOString().replace(/\.\d+/, "");
  const request = { title: n.name(), after: at(-2000), before: at(2000), markdown: markdown || undefined };
  const cmd =
    "umask 077; rm -f " + shq(CHECKLIST_OUT) +
    "; /usr/bin/shortcuts run " + shq(checklists.id) + " --input-path " + shq(CHECKLIST_IN) + " --output-path " + shq(CHECKLIST_OUT) + " & run=$!" +
    "; (sleep " + seconds + "; kill $run) >/dev/null 2>&1 & timer=$!" +
    "; wait $run; code=$?; kill $timer 2>/dev/null; if [ $code = 143 ]; then echo TIMED_OUT; else exit $code; fi";
  const before = n.plaintext();
  let out = null;
  try {
    writePrivate(CHECKLIST_IN, JSON.stringify(request));
    // A note that was only just created can take a moment to show up in Shortcuts.
    for (let tries = 0; tries < 5 && (out === null || out === "NOT_FOUND 0"); tries++) {
      if (tries) delay(1);
      if (/TIMED_OUT/.test(sh(cmd))) {
        // On a busy Mac, the text can be in the note well before the run is over.
        delay(1);
        if (!markdown || n.plaintext() === before) throw Object.assign(new Error(TOO_SLOW), { slow: true });
        out = "OK";
      } else {
        out = (readFile(CHECKLIST_OUT) || "").trim();
      }
    }
    if (!/^(OK|NOT_FOUND)\b/.test(out)) fail("the RezPoint Checklist shortcut gave no answer.");
    setChecklists("ready");
  } catch (e) {
    // While setup is still asking, it decides.
    if (markdown && checklists.state !== "asking") setChecklists("blocked", e.message);
    throw e;
  } finally {
    sh("rm -f " + shq(CHECKLIST_IN) + " " + shq(CHECKLIST_OUT));
  }
  if (out.startsWith("NOT_FOUND")) fail("Shortcuts couldn't tell which note it is.");
  return out.slice(3);
}

// Fills a note that only has its title. If that can't be a checklist, the user
// still gets their list, as bullets, and hears why.
function fillWithChecklist(n, title, body) {
  try {
    runChecklistShortcut(n, textToMarkdown(body), 25);
    return {};
  } catch (e) {
    n.body = noteHtml(title, body);
    return { message: "Added as a bulleted list, not a checklist, because " + e.message };
  }
}

// macOS asks two questions the first time: looking notes up, and adding to one.
// Doing both on a throwaway note gets them answered now, not in the middle of a
// request. The site calls a Mac offline after two minutes, so stop before that and
// ask again after the next claim, up to three times.
function setUpChecklists() {
  let n = null;
  checklists.tries++;
  try {
    n = newNote(defaultFolder(), "RezPoint setup check (safe to delete)");
    runChecklistShortcut(n, "- [ ] Checklists work", 80);
    if (!hasChecklist(runChecklistShortcut(n, null, 20))) fail("Notes didn't make a checklist.");
  } catch (e) {
    setChecklists(e.slow && checklists.tries < 3 ? "asking" : "blocked", e.message);
  }
  if (n) safe(() => Notes.delete(n));
}

// True for checklists as well as bulleted lists: both are a <ul> in the note's HTML.
function hasList(n) {
  return /<ul/i.test(n.body());
}

function newNote(folder, title, body) {
  const n = Notes.Note({ body: noteHtml(title, body || "") });
  folder.notes.push(n);
  return n;
}

// Renaming --------------------------------------------------------------------
// A note's title is its first line. Setting n.name leaves that line as it was, and the
// next time the note is edited, Notes goes back to the title it finds there. So the line
// itself has to change, which is only possible by writing the whole note again. There are
// two ways to do that, and neither keeps everything:
//   HTML      turns checklists into bullets, and headings into bold text
//   Markdown  goes through the checklist shortcut, and knows no colors or underlining
// Unless a note is just text, it's tried on a copy which of them keeps the note the same.
// A table or an attachment would be lost either way, so a note with one is left alone.

const HTML_TAG = /(<(?:"[^"]*"|'[^']*'|[^'">])*>)/;
// The only tags in the HTML of a note without tables and attachments.
const TEXT_TAG = /^<\/?(div|p|br|h[1-6]|b|strong|i|em|u|s|strike|span|font|tt|a|ul|ol|li)\b/i;
const LINE_TAG = /^<\/?(div|p|h[1-6]|ul|ol|li)\b/i;
const LIST_ITEM = /^\s*([-*+]|\d+[.)])\s/;

// \uFFFC is where an attachment sits in the text.
function hasText(text) {
  return /[^\s\uFFFC]/.test(text.replace(/&nbsp;?/g, " "));
}

function firstLine(n) {
  return (String(n.plaintext() || "").split(/[\n\u2028]/).find(hasText) || "").trim();
}

// A note's HTML, to write it back. Notes on macOS 27 leaves out the semicolon of "&lt;",
// and a real one after it would get lost.
function noteBody(n) {
  const parts = n.body().split(HTML_TAG);
  const semicolons = (text) => text.split(";").length;
  if (semicolons(parts.filter((part) => part[0] !== "<").join("")) !== semicolons(n.plaintext())) return parts.join("");
  return parts.map((part) => (part[0] === "<" ? part : part.replace(/&(amp|lt|gt|quot|nbsp)/g, "&$1;"))).join("");
}

// The HTML with another text in its first line, which keeps its style.
function withFirstLine(html, title) {
  let where = "above";
  const parts = html.split(HTML_TAG).map((part) => {
    if (part[0] === "<") {
      if (where === "in" && (LINE_TAG.test(part) || /^<br/i.test(part))) where = "below";
      return part;
    }
    if (where === "in") return "";
    if (where === "below" || !hasText(part)) return part;
    where = "in";
    return escapeHtml(title);
  });
  return where === "above" ? noteHtml(title) + html : parts.join("");
}

// The HTML up to the end of its first line, or null if that's an item in a list.
function upToFirstLine(html) {
  let out = "";
  let depth = 0;
  let found = false;
  for (const part of html.split(HTML_TAG)) {
    out += part;
    if (part[0] !== "<") found = found || hasText(part);
    else if (/^<[uo]l\b/i.test(part)) return null;
    else if (!/^<br/i.test(part)) depth += part[1] === "/" ? -1 : 1;
    if (found && !depth) break;
  }
  return out;
}

// Each line below the first one with the tags it's in, to compare. Notes writes some things
// in more than one way: the system font, and breaks and spaces at the end of a line.
function htmlLines(html) {
  const lines = [""];
  const open = [];
  let tags = "";
  for (const part of html.split(HTML_TAG)) {
    if (LINE_TAG.test(part)) {
      lines.push("");
      tags = "";
    }
    if (part[0] !== "<") {
      const now = open.filter((tag) => tag !== "<font>").join("");
      const text = part.replace(/\n/g, "");
      if (!text) continue;
      lines[lines.length - 1] += (now === tags ? "" : now) + text;
      tags = now;
    } else if (/^<br/i.test(part)) {
      lines[lines.length - 1] += "\n";
    } else if (part[1] === "/") {
      open.pop();
    } else {
      open.push(part.replace(/ face="\.[^"]*"/i, ""));
    }
  }
  const all = lines.filter((line) => line).map((line) => line.trimEnd());
  return all.slice(all.findIndex(hasText) + 1).join("\n").trimEnd().split("\n");
}

// Each line below the first one as Markdown. What the shortcut returns has the ticks and
// other formatting, but not the title, some lines twice, and nothing escaped. So the text
// is taken from the note itself, unless there's formatting in it.
function markdownLines(n, markdown) {
  const lines = n.plaintext().trimEnd().split("\n").map((line) => line.trimEnd());
  const title = lines.splice(0, lines.findIndex(hasText) + 1).pop();
  const rows = markdown.split("\n").map((row) => row.trimEnd().replace(/\[([^\]]+)\]\(\1\)/g, "$1")).filter((row) => row);
  const letters = (text) => text.replace(/\]\([^)]*\)/g, "").replace(/[\s\\`*_~=#[\]()<>|-]/g, "");
  let last = title;
  return lines.map((line) => {
    if (!line) return "";
    while (rows.length > 1 && letters(rows[0]) === letters(last) && !letters(rows[0]).includes(letters(line))) rows.shift();
    const row = (last = rows.shift() || "");
    if (row === line) return escapeMarkdown(line);
    const mark = (/^\s*(?:[-*+]|\d+[.)])\s(?:\[[ xX]\]\s)?|^#+\s/.exec(row) || [""])[0];
    return row === mark + line ? mark + escapeMarkdown(line) : row;
  });
}

// Those lines in as many parts as it takes to add them again as they were: text right
// after a list would join its last item, unless it's added on its own.
function inParts(lines) {
  const parts = [[]];
  lines.forEach((line, i) => {
    const afterList = i > 0 && LIST_ITEM.test(lines[i - 1]);
    if (afterList && line && !LIST_ITEM.test(line) && !HEADING.test(line)) parts.push([]);
    parts[parts.length - 1].push(line);
  });
  if (parts.length > 8) fail("there are too many lists in it.");
  return parts.map((part) => part.join("\n"));
}

// Writes a note with this HTML, which has the new title, in the way that keeps the rest
// the same on a copy. The copy is also the way back if it goes wrong halfway, so it's only
// deleted when all went well.
function rewriteNote(n, title, html) {
  const modified = n.modificationDate().getTime();
  // Only the shortcut can tell whether a list is a checklist.
  const read = /<[uo]l\b/i.test(html) || checklists.state === "ready";
  const markdown = (note) => (read ? markdownLines(note, runChecklistShortcut(note, null, 10)) : []);
  const lines = markdown(n);
  const want = lines.concat(htmlLines(n.body()));
  const change = (note) => {
    const got = markdown(note).concat(htmlLines(note.body()));
    const at = want.concat(got).findIndex((_, i) => want[i] !== got[i]);
    return at < 0 ? null : "“" + (want[at] || "").slice(0, 80) + "” would turn into “" + (got[at] || "").slice(0, 80) + "”.";
  };

  const ways = [];
  if (!lines.some((line) => CHECK_ITEM.test(line))) ways.push((note) => (note.body = html));
  if (read) {
    ways.push((note) => {
      note.body = upToFirstLine(html);
      for (const part of inParts(lines)) runChecklistShortcut(note, part, 25);
    });
  }

  const copy = newNote(defaultFolder(), title);
  let write = null;
  try {
    let problem = null;
    write = ways.find((way) => {
      way(copy);
      problem = change(copy);
      return !problem;
    });
    if (problem) fail(problem);
    if (n.modificationDate().getTime() !== modified) fail("the note was edited in the meantime.");
  } catch (e) {
    safe(() => Notes.delete(copy));
    throw e;
  }
  const kept = " A copy of the note as it was, with the new title, is in the folder \"" + safe(() => copy.container().name(), "Notes") + "\".";
  try {
    write(n);
  } catch (e) {
    n.body = html;
    return { message: "The note was renamed, but lost its checklists and headings, because " + e.message + kept };
  }
  if (safe(() => change(n), "?")) return { message: "The note was renamed, but the rest of it may not be the same as before." + kept };
  safe(() => Notes.delete(copy));
  return {};
}

function renameNote(n, newTitle) {
  const title = String(newTitle).replace(/\s+/g, " ").trim();
  if (!title) fail("A note's title can't be empty.");
  const refuse = (why) => fail("The note wasn't renamed. Its title is its first line, and " + why + " The user can change that line in Notes.");
  if (firstLine(n) === title) {
    // Helpers before 0.6.1 only changed the name, so that can still be another one. Notes
    // shortens long names.
    const name = n.name();
    if (name !== title && !(name.endsWith("…") && title.startsWith(name.slice(0, -1)))) n.name = title;
    return {};
  }
  const html = safe(() => n.attachments.length, 1) ? null : noteBody(n);
  if (html === null || !html.split(HTML_TAG).every((part) => part[0] !== "<" || TEXT_TAG.test(part))) {
    refuse("changing that from outside Notes would damage the table or attachment in the note.");
  }
  const renamed = withFirstLine(html, title);
  const top = upToFirstLine(renamed);
  if (top === null) refuse("that's an item in a list.");
  let extra = {};
  if (!renamed.slice(top.length).replace(/<br>(?=<\/div>)|<\/?div>/gi, "").includes("<")) {
    n.body = renamed; // just text
  } else {
    try {
      extra = rewriteNote(n, title, renamed);
    } catch (e) {
      refuse("changing that from outside Notes could damage the rest of the note, because " + e.message);
    }
  }
  if (firstLine(n) !== title) fail("Notes didn't take the new title. The note's first line is \"" + firstLine(n) + "\".");
  return extra;
}

const noteActions = {
  list_folders() {
    return allFolders().map((f) => ({
      name: f.path,
      account: f.account,
      notes: safe(() => f.folder.notes.length, null),
    }));
  },

  search_notes(p) {
    const limit = p.limit || 20;
    const scope = p.folder ? findFolder(p.folder).notes : Notes.notes;
    let spec = scope;
    if (p.query) {
      spec = p.search_body
        ? scope.whose({ _or: [{ name: { _contains: p.query } }, { plaintext: { _contains: p.query } }] })
        : scope.whose({ name: { _contains: p.query } });
    }
    const ids = safe(() => spec.id(), []);
    const modified = safe(() => spec.modificationDate(), []);
    const order = ids.map((id, i) => ({ id, m: modified[i] ? modified[i].getTime() : 0 }));
    order.sort((a, b) => b.m - a.m);
    const notes = [];
    for (const { id } of order) {
      if (notes.length >= limit) break;
      const s = noteSummary(Notes.notes.byId(id), true);
      if (s.folder === "Recently Deleted") continue;
      notes.push(s);
    }
    return { count: ids.length, notes };
  },

  get_note(p) {
    const n = findNote(p.id);
    const s = noteSummary(n, false);
    if (s.locked) return Object.assign(s, { body: null, message: "This note is locked with a password." });
    Object.assign(s, {
      created: iso(safe(() => n.creationDate())),
      body: safe(() => n.plaintext(), ""),
      attachments: safe(() => n.attachments.length, 0),
    });
    // The plain text doesn't say which lines are checklist items, or which are ticked.
    if (checklists.state === "ready" && hasList(n)) {
      const lines = safe(() => runChecklistShortcut(n, null, 10), "").split("\n").filter((line) => CHECK_ITEM.test(line));
      if (lines.length) s.checklist = lines.map((line) => line.trimEnd());
    }
    return s;
  },

  create_note(p) {
    const folder = p.folder ? findFolder(p.folder) : defaultFolder();
    const checklist = hasChecklist(p.body);
    const n = newNote(folder, p.title, checklist ? "" : p.body);
    const extra = checklist ? fillWithChecklist(n, p.title, p.body) : {};
    return Object.assign({ created: noteSummary(n, true) }, extra);
  },

  update_note(p) {
    const n = findNote(p.id);
    if (safe(() => n.passwordProtected(), false)) fail("This note is locked with a password.");
    let extra = {};
    if (p.body !== undefined) {
      const title = p.title !== undefined ? p.title : n.name();
      const checklist = hasChecklist(p.body);
      n.body = noteHtml(title, checklist ? "" : p.body);
      if (checklist) extra = fillWithChecklist(n, title, p.body);
    } else if (p.title !== undefined) {
      extra = renameNote(n, p.title);
    }
    if (p.append) {
      // A list may be a checklist, which writing the body back would turn into bullets.
      if (hasChecklist(p.append) || (checklists.id && hasList(n))) {
        try {
          runChecklistShortcut(n, textToMarkdown(p.append), 25);
        } catch (e) {
          const renamed = p.title !== undefined && p.body === undefined;
          fail((renamed ? "The note was renamed, but nothing was added to it, because " : "Nothing was added to the note, because ") + e.message);
        }
      } else {
        n.body = noteBody(n) + textToHtml(p.append);
      }
    }
    if (p.folder !== undefined) Notes.move(n, { to: findFolder(p.folder) });
    return Object.assign({ updated: noteSummary(n, true) }, extra);
  },

  delete_note(p) {
    const n = findNote(p.id);
    const summary = noteSummary(n, false);
    Notes.delete(n);
    return { deleted: summary };
  },
};

// ----------------------------------------------------------------- dispatch

const handlers = {
  calendar: calendarActions,
  reminders: reminderActions,
  notes: noteActions,
  system: {
    ping() {
      return { pong: true, info: agentInfo(), now: iso(new Date()) };
    },
  },
};

function dispatch(cmd) {
  const app = handlers[cmd.app];
  const fn = app && app[cmd.action];
  if (!fn) fail("Unsupported action " + cmd.app + "." + cmd.action + " (agent " + AGENT_VERSION + ")");
  return fn(cmd.params || {});
}

// Closing apps ----------------------------------------------------------------
// Scripting an app opens it, even just to read from it. Apps the helper opened are
// closed again once they've been idle for a while. Apps that were already open, or
// that the user has switched to since, are left alone.

const CLOSE_AFTER_MS = 60e3;
const scriptedApps = {
  calendar: { name: "Calendar", app: Calendar },
  reminders: { name: "Reminders", app: Reminders },
  notes: { name: "Notes", app: Notes },
};

// running() doesn't open the app. If it can't tell, assume the user has it open.
function beforeUse(key) {
  const a = scriptedApps[key];
  if (a && !safe(() => a.app.running(), true)) a.opened = true;
}

function afterUse(key) {
  const a = scriptedApps[key];
  if (a) a.usedAt = Date.now();
}

function closeIdleApps() {
  for (const a of Object.values(scriptedApps)) {
    if (!a.opened) continue;
    if (!safe(() => a.app.running(), false) || safe(() => a.app.frontmost(), true)) {
      a.opened = false; // already closed, or the user is in it now
      continue;
    }
    if (Date.now() - a.usedAt < CLOSE_AFTER_MS) continue;
    a.opened = false;
    try {
      a.app.quit();
      log("closed", a.name, "(idle)");
    } catch (e) {
      log("closing", a.name, "failed:", e.message);
    }
  }
}

// Touch each app once so macOS asks for Automation permission right after install.
function warmUp() {
  for (const [name, f] of [
    ["Calendar", () => Calendar.calendars.name()],
    ["Reminders", () => Reminders.lists.name()],
    ["Notes", () => Notes.folders.name()],
  ]) {
    beforeUse(name.toLowerCase());
    try {
      f();
      log("access ok:", name);
    } catch (e) {
      log("access to", name, "failed:", e.message, "- allow it in System Settings > Privacy & Security > Automation");
    }
    afterUse(name.toLowerCase());
  }
  // Repeating reminders go through EventKit, which has its own permission.
  try {
    eventStore();
    log("access ok: Reminders (repeats)");
  } catch (e) {
    log("repeating reminders unavailable:", e.message);
  }
}

// osascript calls run(); RezPoint Helper.app's launcher loads this file and calls main().
function run() {
  return main();
}

function main() {
  const raw = readFile(CONFIG_PATH);
  if (!raw) fail("Missing config at " + CONFIG_PATH + " - run install.sh first");
  const cfg = JSON.parse(raw);
  if (!cfg.server_url || !cfg.agent_token) fail("Config at " + CONFIG_PATH + " is incomplete - re-run the install command from Settings");
  writePrivate(HEADERS_PATH, "authorization: Bearer " + cfg.agent_token + "\n");
  const pollSeconds = cfg.poll_seconds || 2;
  log("RezPointMCP agent " + AGENT_VERSION + " starting");
  warmUp();

  known = safe(() => JSON.parse(readFile(CHECKLIST_KNOWN))) || known;
  if (!safe(() => sh("/usr/bin/grep -c interpretAsMarkdown " + shq(NOTES_ACTIONS)))) setChecklists("unsupported");

  let info = agentInfo();
  let infoAt = Date.now();
  let checkedAt = 0;
  let backoff = pollSeconds;

  for (;;) {
    if (Date.now() - infoAt > 10 * 60e3) {
      info = agentInfo();
      infoAt = Date.now();
    }
    // Look often until checklists work, so setup continues soon after the shortcut is added.
    if (checklists.state !== "unsupported" && Date.now() - checkedAt > (checklists.state === "ready" ? 60e3 : 10e3)) {
      checkChecklists();
      checkedAt = Date.now();
    }

    let commands = [];
    try {
      const agent_info = Object.assign({}, info, { checklists: checklists.state, checklists_error: checklists.error });
      commands = api(cfg, "claim", { agent_info, limit: 5 }) || [];
      backoff = pollSeconds;
    } catch (e) {
      log("poll failed:", e.message);
      backoff = Math.min(backoff * 2, 60);
    }

    for (const cmd of commands) {
      const started = Date.now();
      let ok = true;
      let result = null;
      let error = null;
      beforeUse(cmd.app);
      try {
        result = dispatch(cmd);
      } catch (e) {
        ok = false;
        error = e && e.message ? e.message : String(e);
      }
      afterUse(cmd.app);
      log(cmd.app + "." + cmd.action, ok ? "ok" : "failed: " + error, "(" + (Date.now() - started) + "ms)");
      try {
        api(cfg, "complete", { command_id: cmd.id, ok: ok, result: result, error: error });
      } catch (e) {
        log("reporting result failed:", e.message);
      }
    }

    closeIdleApps();

    if (checklists.state === "asking") {
      beforeUse("notes");
      setUpChecklists(); // the claim above told the site
      afterUse("notes");
    } else if (!commands.length) delay(backoff);
  }
}
