import ICAL from "ical.js";
import { type DAVAddressBook, type DAVVCard, createDAVClient } from "tsdav";
import { type ICloudCredentials, ICloudAuthError, basicAuth } from "./icloud";

// iCloud Contacts over CardDAV, using the same app-specific password as
// Calendar. Contacts are fetched when Claude asks and never stored.

const SERVER_URL = () => process.env.CARDDAV_SERVER_URL ?? "https://contacts.icloud.com";

export type Contact = {
  id: string;
  name: string;
  emails: string[];
  phones: string[];
  birthday: string | null;
  organization: string | null;
  notes: string | null;
};

async function connect(c: ICloudCredentials) {
  const res = await fetch(SERVER_URL(), {
    method: "PROPFIND",
    headers: { authorization: basicAuth(c), depth: "0", "content-type": "application/xml; charset=utf-8" },
    body: '<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:current-user-principal/></d:prop></d:propfind>',
    signal: AbortSignal.timeout(15000),
  });
  if (res.status === 401 || res.status === 403) throw new ICloudAuthError();
  if (!res.ok && res.status !== 207) throw new Error(`iCloud Contacts returned HTTP ${res.status}`);

  const client = await createDAVClient({
    serverUrl: SERVER_URL(),
    credentials: { username: c.appleId, password: c.password },
    authMethod: "Basic",
    defaultAccountType: "carddav",
  });
  const books = await client.fetchAddressBooks();
  if (!books.length) throw new Error("No iCloud address book found for this Apple ID.");
  return { client, books };
}

type Session = Awaited<ReturnType<typeof connect>>;

/** Check contacts access when connecting iCloud. Never throws. */
export async function checkContacts(c: ICloudCredentials) {
  try {
    await connect(c);
    return true;
  } catch {
    return false;
  }
}

// ------------------------------------------------------------------ vCards

function values(card: ICAL.Component, name: string): string[] {
  return card
    .getAllProperties(name)
    .map((p) => p.getFirstValue())
    .map((v) => (typeof v === "string" ? v : v == null ? "" : String(v)))
    .map((v) => v.replace(/^mailto:|^tel:/i, "").replace(/\\([;,])/g, "$1").trim())
    .filter(Boolean);
}

function first(card: ICAL.Component, name: string) {
  return values(card, name)[0] ?? null;
}

function displayName(card: ICAL.Component) {
  const fn = first(card, "fn");
  if (fn) return fn;
  const n = card.getFirstPropertyValue("n");
  if (Array.isArray(n)) return [n[1], n[0]].filter(Boolean).join(" ").trim() || "(no name)";
  return first(card, "org") ?? "(no name)";
}

function birthday(card: ICAL.Component) {
  const v = card.getFirstPropertyValue("bday");
  if (!v) return null;
  const s = String(v);
  // iCloud writes 1604 as the year when only month and day are known.
  const m = s.match(/(\d{4})-?(\d{2})-?(\d{2})/);
  if (!m) return s;
  return m[1] === "1604" ? `--${m[2]}-${m[3]}` : `${m[1]}-${m[2]}-${m[3]}`;
}

export function parseVCard(data: string, url: string): Contact | null {
  let card: ICAL.Component;
  try {
    card = new ICAL.Component(ICAL.parse(data));
  } catch {
    return null;
  }
  if (card.name !== "vcard") return null;
  // Skip iCloud contact groups.
  if (/^group$/i.test(first(card, "x-addressbookserver-kind") ?? "")) return null;
  return {
    id: url,
    name: displayName(card),
    emails: values(card, "email"),
    phones: values(card, "tel"),
    birthday: birthday(card),
    organization: (() => {
      const org = card.getFirstPropertyValue("org");
      return Array.isArray(org) ? org.filter(Boolean).join(", ") || null : org ? String(org) : null;
    })(),
    notes: first(card, "note"),
  };
}

function esc(v: string) {
  return v.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/([,;])/g, "\\$1");
}

export type ContactInput = {
  first_name?: string;
  last_name?: string;
  emails?: string[];
  phones?: string[];
  birthday?: string;
  organization?: string;
  notes?: string;
};

function bdayValue(b: string) {
  // Month and day only: iCloud's convention is year 1604.
  const md = b.match(/^--?(\d{2})-?(\d{2})$/);
  return md ? `1604-${md[1]}-${md[2]}` : b;
}

export function buildVCard(uid: string, c: ContactInput) {
  const first = c.first_name?.trim() ?? "";
  const last = c.last_name?.trim() ?? "";
  const fn = [first, last].filter(Boolean).join(" ") || c.organization?.trim() || c.emails?.[0] || "New contact";
  const lines = [
    "BEGIN:VCARD",
    "VERSION:3.0",
    "PRODID:-//RezPointMCP//EN",
    `UID:${uid}`,
    `N:${esc(last)};${esc(first)};;;`,
    `FN:${esc(fn)}`,
    ...(c.organization ? [`ORG:${esc(c.organization)};`] : []),
    ...(c.emails ?? []).map((e, i) => `EMAIL;type=INTERNET${i === 0 ? ";type=pref" : ""}:${e.trim()}`),
    ...(c.phones ?? []).map((t, i) => `TEL${i === 0 ? ";type=pref" : ""}:${t.trim()}`),
    ...(c.birthday ? [`BDAY:${bdayValue(c.birthday)}`] : []),
    ...(c.notes ? [`NOTE:${esc(c.notes)}`] : []),
    "END:VCARD",
  ];
  return lines.join("\r\n") + "\r\n";
}

/** Apply changes to an existing vCard, keeping everything we don't touch. */
export function updateVCard(data: string, c: ContactInput & { add_emails?: string[]; add_phones?: string[] }) {
  const card = new ICAL.Component(ICAL.parse(data));
  if (c.first_name !== undefined || c.last_name !== undefined) {
    const n = card.getFirstPropertyValue("n");
    const parts = Array.isArray(n) ? [...n] : ["", "", "", "", ""];
    if (c.last_name !== undefined) parts[0] = c.last_name;
    if (c.first_name !== undefined) parts[1] = c.first_name;
    card.updatePropertyWithValue("n", parts);
    card.updatePropertyWithValue("fn", [parts[1], parts[0]].filter(Boolean).join(" "));
  }
  const replaceAll = (name: string, list: string[] | undefined) => {
    if (list === undefined) return;
    card.removeAllProperties(name);
    for (const v of list) card.addPropertyWithValue(name, v.trim());
  };
  replaceAll("email", c.emails);
  replaceAll("tel", c.phones);
  for (const e of c.add_emails ?? []) card.addPropertyWithValue("email", e.trim());
  for (const t of c.add_phones ?? []) card.addPropertyWithValue("tel", t.trim());
  if (c.birthday !== undefined) {
    card.removeAllProperties("bday");
    if (c.birthday) card.addPropertyWithValue("bday", bdayValue(c.birthday));
  }
  if (c.organization !== undefined) {
    card.removeAllProperties("org");
    if (c.organization) card.addPropertyWithValue("org", c.organization);
  }
  if (c.notes !== undefined) {
    card.removeAllProperties("note");
    if (c.notes) card.addPropertyWithValue("note", c.notes);
  }
  return card.toString();
}

// ----------------------------------------------------------------- actions

async function allCards(s: Session) {
  const perBook = await Promise.all(s.books.map((book) => s.client.fetchVCards({ addressBook: book })));
  return perBook.flat();
}

function matches(c: Contact, q: string) {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  const digits = needle.replace(/\D/g, "");
  return (
    c.name.toLowerCase().includes(needle) ||
    c.emails.some((e) => e.toLowerCase().includes(needle)) ||
    (c.organization?.toLowerCase().includes(needle) ?? false) ||
    (digits.length >= 4 && c.phones.some((p) => p.replace(/\D/g, "").includes(digits)))
  );
}

async function find(s: Session, id: string) {
  const book = s.books
    .filter((b: DAVAddressBook) => id.startsWith(b.url))
    .sort((a, b) => b.url.length - a.url.length)[0];
  if (!book) throw new Error("That contact id doesn't belong to your iCloud contacts.");
  const cards = await s.client.fetchVCards({ addressBook: book, objectUrls: [id] });
  const card = cards.find((c: DAVVCard) => c.url === id) ?? cards[0];
  if (!card?.data) throw new Error(`No contact with id ${id}. It may have been deleted.`);
  return card;
}

async function ensureOk(res: Response, what: string) {
  if (res.status === 401 || res.status === 403) throw new ICloudAuthError();
  if (res.status === 412) throw new Error(`The contact changed on another device while ${what}. Please try again.`);
  if (!res.ok) throw new Error(`iCloud returned HTTP ${res.status} while ${what}.`);
}

export const icloudContacts = {
  async search(creds: ICloudCredentials, p: { query: string; limit?: number }) {
    const s = await connect(creds);
    const contacts = (await allCards(s))
      .map((c) => (c.data ? parseVCard(c.data, c.url) : null))
      .filter((c): c is Contact => !!c && matches(c, p.query))
      .sort((a, b) => a.name.localeCompare(b.name));
    const limit = p.limit ?? 20;
    return { count: contacts.length, truncated: contacts.length > limit, contacts: contacts.slice(0, limit) };
  },

  async create(creds: ICloudCredentials, p: ContactInput) {
    const s = await connect(creds);
    const uid = crypto.randomUUID().toUpperCase();
    const book = s.books[0];
    const filename = `${uid}.vcf`;
    const data = buildVCard(uid, p);
    await ensureOk(await s.client.createVCard({ addressBook: book, vCardString: data, filename }), "creating the contact");
    const url = new URL(filename, book.url.endsWith("/") ? book.url : `${book.url}/`).toString();
    return { created: parseVCard(data, url) };
  },

  async update(creds: ICloudCredentials, p: ContactInput & { id: string; add_emails?: string[]; add_phones?: string[] }) {
    const s = await connect(creds);
    const card = await find(s, p.id);
    const data = updateVCard(card.data as string, p);
    await ensureOk(
      await s.client.updateVCard({ vCard: { url: card.url, etag: card.etag, data } }),
      "saving the contact",
    );
    return { updated: parseVCard(data, card.url) };
  },
};

/**
 * Turn guest names or emails into attendee addresses. Anything that isn't an
 * email is looked up in contacts; unclear matches are reported, not guessed.
 */
export async function resolveAttendees(creds: ICloudCredentials | null, guests: string[]) {
  const out: { email: string; name?: string }[] = [];
  const problems: string[] = [];
  const names = guests.map((g) => g.trim()).filter(Boolean);
  const lookups = names.filter((g) => !g.includes("@"));
  let contacts: Contact[] = [];
  if (lookups.length) {
    if (!creds) {
      return { attendees: [], problems: [`Use email addresses for guests, or connect iCloud so names can be looked up in contacts.`] };
    }
    const s = await connect(creds);
    contacts = (await allCards(s)).map((c) => (c.data ? parseVCard(c.data, c.url) : null)).filter((c): c is Contact => !!c);
  }
  for (const g of names) {
    if (g.includes("@")) {
      out.push({ email: g });
      continue;
    }
    const exact = contacts.filter((c) => c.name.toLowerCase() === g.toLowerCase() && c.emails.length);
    const hits = exact.length ? exact : contacts.filter((c) => matches(c, g) && c.emails.length);
    // Duplicate cards for the same person often share an address; that isn't ambiguous.
    const unique = [...new Map(hits.flatMap((h) => h.emails.map((e) => [e.toLowerCase(), { email: e, name: h.name }]))).values()];
    if (unique.length === 1) {
      out.push(unique[0]);
    } else if (hits.length === 0) {
      problems.push(`No contact with an email matches "${g}".`);
    } else {
      const options = hits.slice(0, 5).flatMap((h) => h.emails.map((e) => `${h.name} <${e}>`));
      problems.push(`"${g}" matches more than one address: ${options.join("; ")}. Ask which one to use.`);
    }
  }
  return { attendees: out, problems };
}
