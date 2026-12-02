import Link from "next/link";
import type { ReactNode } from "react";
import { CalendarIcon, ContactsIcon, NotesIcon, RemindersIcon } from "@/components/app-icons";
import CopyField from "@/components/copy-field";
import { MCP_PATH } from "@/lib/oauth";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";
import { PRO_ANNUAL_PRICE_LABEL, PRO_PRICE_LABEL, annualPlanAvailable } from "@/lib/stripe";

// Only the home page sets this; child pages set their own or none.
export const metadata = { alternates: { canonical: "/" } };

const Glyph = ({ children }: { children: ReactNode }) => (
  <span className="app-glyph" aria-hidden>
    {children}
  </span>
);

const APPS = [
  {
    name: "Calendar",
    icon: <CalendarIcon />,
    via: "iCloud",
    mac: false,
    can: "See your schedule, add, move and cancel events, invite people, find a free time and set events to repeat.",
  },
  {
    name: "Contacts",
    icon: <ContactsIcon />,
    via: "iCloud",
    mac: false,
    can: "Look up, add and update contacts, and invite people to events by name.",
  },
  {
    name: "Reminders",
    icon: <RemindersIcon />,
    via: "Your Mac",
    mac: true,
    can: "List, add, complete, move and repeat reminders in any of your lists.",
  },
  {
    name: "Notes",
    icon: <NotesIcon />,
    via: "Your Mac",
    mac: true,
    can: "Search, read and create notes, add to them, and move them between folders.",
  },
];

type Row = { label: string; free: string | boolean; pro: string | boolean };
const PLAN_ROWS: Row[] = [
  { label: "Calendar, Contacts, Reminders and Notes", free: true, pro: true },
  { label: "Invitations and finding a free time", free: true, pro: true },
  { label: "Changes per month (lookups don’t count)", free: "200", pro: "Unlimited" },
  { label: "Changes wait for an offline Mac", free: "Up to 24 hours", pro: "Until it’s back" },
  { label: "Activity history", free: "7 days", pro: "30 days" },
  { label: "Undo iCloud Calendar changes", free: false, pro: true },
];

function Cell({ value }: { value: string | boolean }) {
  if (value === true)
    return (
      <>
        <span className="yes" aria-hidden>
          ✓
        </span>
        <span className="sr-only">Included</span>
      </>
    );
  if (value === false)
    return (
      <>
        <span className="no" aria-hidden>
          —
        </span>
        <span className="sr-only">Not included</span>
      </>
    );
  return <>{value}</>;
}

/** "US$4.99/month" -> "4.99" (for search engines' structured data). */
function priceNumber(label: string) {
  return label.match(/\d+(?:\.\d+)?/)?.[0] ?? "0";
}

type Props = { searchParams: Promise<{ account?: string }> };

export default async function Home({ searchParams }: Props) {
  const deleted = (await searchParams).account === "deleted";
  const annual = annualPlanAvailable();
  const connectorUrl = `${SITE_URL}${MCP_PATH}`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: SITE_NAME,
    url: `${SITE_URL}/`,
    description: SITE_DESCRIPTION,
    applicationCategory: "ProductivityApplication",
    operatingSystem: "Web, macOS, iOS",
    image: `${SITE_URL}/icon.png`,
    publisher: { "@type": "Organization", name: "RezPoint Inc.", url: "https://www.rezpoint.xyz/" },
    offers: [
      { "@type": "Offer", name: "Free", price: "0", priceCurrency: "USD" },
      { "@type": "Offer", name: "Pro (monthly)", price: priceNumber(PRO_PRICE_LABEL), priceCurrency: "USD" },
      ...(annual
        ? [{ "@type": "Offer", name: "Pro (yearly)", price: priceNumber(PRO_ANNUAL_PRICE_LABEL), priceCurrency: "USD" }]
        : []),
    ],
  };

  return (
    <main id="content">
      <script
        type="application/ld+json"
        // Static, server-built JSON; "<" is escaped so it can't close the tag.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />

      {deleted && (
        <div className="container">
          <p className="notice ok-notice account-deleted" role="status">
            Your account and its data have been deleted. Remember to remove the connector in Claude&rsquo;s settings.
          </p>
        </div>
      )}

      <section className="container hero" aria-labelledby="hero-title">
        <div>
          <h1 id="hero-title">Ask Claude to handle your Apple Calendar, Reminders, Notes and Contacts.</h1>
          <p className="lede">
            RezPoint MCP is a connector you add once in Claude. Calendar and Contacts work through iCloud on any device
            you use Claude. Reminders and Notes go through a small helper on your Mac.
          </p>
          <div className="actions">
            <Link href="/sign-in" className="btn btn-primary btn-lg">
              Start free
            </Link>
            <Link href="#how">See how it works</Link>
          </div>
          <p className="fine-print">Free plan: 200 changes a month. No card needed.</p>
        </div>

        <figure className="example">
          <div className="example-ask">
            <span className="example-label">You ask Claude</span>
            <p>
              &ldquo;Move my dentist appointment to Thursday at 4, remind me the day before to confirm, and add a note
              with the questions I want to ask.&rdquo;
            </p>
          </div>
          <div className="example-run">
            <span className="example-label">Claude uses RezPoint MCP</span>
            <ol className="example-steps">
              <li>
                <Glyph>
                  <CalendarIcon />
                </Glyph>
                <code className="tool">calendar_update_event</code>
                <span className="tool-result">Dentist moved to Thursday, 4:00–5:00 PM</span>
              </li>
              <li>
                <Glyph>
                  <RemindersIcon />
                </Glyph>
                <code className="tool">reminders_create</code>
                <span className="tool-result">&ldquo;Confirm dentist&rdquo; on Wednesday, 9:00 AM</span>
              </li>
              <li>
                <Glyph>
                  <NotesIcon />
                </Glyph>
                <code className="tool">notes_create</code>
                <span className="tool-result">&ldquo;Questions for the dentist&rdquo;</span>
              </li>
            </ol>
          </div>
          <figcaption>An example request. The tool names are the connector&rsquo;s real ones.</figcaption>
        </figure>
      </section>

      <section className="home-section" aria-labelledby="apps-title">
        <div className="container">
          <div className="section-head">
            <h2 id="apps-title">What it works with</h2>
            <p>Four Apple apps, reached the way Apple allows: iCloud where it has an API, your Mac where it doesn&rsquo;t.</p>
          </div>
          <div className="table-wrap">
            <table className="data-table apps-table">
              <thead>
                <tr>
                  <th scope="col">App</th>
                  <th scope="col">Connects through</th>
                  <th scope="col">What you can ask for</th>
                </tr>
              </thead>
              <tbody>
                {APPS.map((a) => (
                  <tr key={a.name}>
                    <th scope="row">
                      <span className="app-cell">
                        <Glyph>{a.icon}</Glyph>
                        {a.name}
                      </span>
                    </th>
                    <td className={a.mac ? "via via-mac" : "via"}>{a.via}</td>
                    <td>{a.can}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="table-note">
            The Mac helper only works while your Mac is on, awake and signed in to iCloud. Changes made while it&rsquo;s
            offline wait in a queue: up to 24 hours on Free, or until the Mac is back on Pro.
          </p>
        </div>
      </section>

      <section className="home-section" id="how" aria-labelledby="how-title">
        <div className="container">
          <div className="section-head">
            <h2 id="how-title">How it works</h2>
            <p>Claude talks to RezPoint MCP, which passes each request to iCloud or to your Mac and sends the result back.</p>
          </div>
          <ol className="how-steps">
            <li>
              <h3>Connect your Apple account</h3>
              <p>
                Sign in, then enter an app-specific password for iCloud Calendar and Contacts. For Reminders and Notes,
                install the Mac helper with one Terminal command.
              </p>
            </li>
            <li>
              <h3>Add the connector in Claude</h3>
              <p>
                In Claude, open <strong>Settings → Connectors → Add custom connector</strong> and paste this URL:
              </p>
              <CopyField value={connectorUrl} />
            </li>
            <li>
              <h3>Ask in plain words</h3>
              <ul className="examples-inline">
                <li>&ldquo;What&rsquo;s on my calendar tomorrow?&rdquo;</li>
                <li>&ldquo;Remind me to call the bank at 10.&rdquo;</li>
                <li>&ldquo;Add milk to my Groceries note.&rdquo;</li>
              </ul>
            </li>
          </ol>
        </div>
      </section>

      <section className="home-section" aria-labelledby="keeps-title">
        <div className="container keeps">
          <div className="section-head">
            <h2 id="keeps-title">What RezPoint keeps</h2>
            <p>
              Your calendars, reminders, notes and contacts stay in iCloud and on your Mac. Here&rsquo;s what passes
              through RezPoint and how long it stays.
            </p>
            <p>
              <Link href="/privacy">Read the privacy policy</Link>
            </p>
          </div>
          <dl>
            <div>
              <dt>Your Apple connection</dt>
              <dd>Your Apple ID email and app-specific password, encrypted. Disconnect at any time.</dd>
            </div>
            <div>
              <dt>Changes Claude makes</dt>
              <dd>A record of each change, kept for 30 days so you can review it and undo it.</dd>
            </div>
            <div>
              <dt>Mac helper requests</dt>
              <dd>Requests and their results, deleted 7 days after they finish (lookups after 1 day).</dd>
            </div>
            <div>
              <dt>What Claude receives</dt>
              <dd>
                The result of each request goes back to Claude so it can answer you. Anthropic handles that under its
                own privacy policy. We don&rsquo;t read your conversations.
              </dd>
            </div>
            <div>
              <dt>What we never do</dt>
              <dd>Sell your data, show ads, or use tracking cookies.</dd>
            </div>
          </dl>
        </div>
      </section>

      <section className="home-section" id="pricing" aria-labelledby="pricing-title">
        <div className="container">
          <div className="section-head">
            <h2 id="pricing-title">Pricing</h2>
            <p>Start on Free. Upgrade when you want unlimited changes, a queue that waits for your Mac, and undo.</p>
          </div>
          <div className="table-wrap">
            <table className="data-table pricing-table">
              <caption className="sr-only">Free and Pro plans compared</caption>
              <thead>
                <tr>
                  <td />
                  <th scope="col">Free</th>
                  <th scope="col">Pro</th>
                </tr>
              </thead>
              <tbody>
                <tr className="price-row">
                  <th scope="row">Price</th>
                  <td>
                    US$0<span>No card needed</span>
                  </td>
                  <td>
                    {PRO_PRICE_LABEL}
                    <span>{annual ? `or ${PRO_ANNUAL_PRICE_LABEL}` : "Billed monthly"}</span>
                  </td>
                </tr>
                {PLAN_ROWS.map((r) => (
                  <tr key={r.label}>
                    <th scope="row">{r.label}</th>
                    <td>
                      <Cell value={r.free} />
                    </td>
                    <td>
                      <Cell value={r.pro} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="disclosure">
            Prices are in US dollars. Pro renews automatically every {annual ? "month or year" : "month"} until you
            cancel. You can cancel at any time from the billing portal, and Pro stays active until the end of the period
            you&rsquo;ve paid for. See the <Link href="/terms#billing">Terms</Link> for details.
          </p>
          <div className="actions pricing-actions">
            <Link href="/sign-in" className="btn btn-primary">
              Start free
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
