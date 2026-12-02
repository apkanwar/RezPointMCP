import Link from "next/link";
import { CalendarIcon, NotesIcon, RemindersIcon } from "@/components/app-icons";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";
import { PRO_ANNUAL_PRICE_LABEL, PRO_PRICE_LABEL, annualPlanAvailable } from "@/lib/stripe";

const APPS = [
  { icon: <CalendarIcon />, name: "Calendar", desc: "Add, move and cancel events.", tag: "iCloud" },
  { icon: <RemindersIcon />, name: "Reminders", desc: "Create to-dos and tick them off.", tag: "Mac" },
  { icon: <NotesIcon />, name: "Notes", desc: "Jot down, search and add to notes.", tag: "Mac" },
];

const FREE = [
  "Calendar, Reminders, Notes and Contacts",
  "Invites and find a free time",
  "200 changes a month",
  "7 days of activity",
];
const PRO = ["Everything in Free", "Unlimited changes", "Queue waits for your Mac", "Undo and 30 days of activity"];

// Only the home page sets this; child pages set their own or none.
export const metadata = { alternates: { canonical: "/" } };

/** "US$4.99/month" -> "4.99" (for search engines' structured data). */
function priceNumber(label: string) {
  return label.match(/\d+(?:\.\d+)?/)?.[0] ?? "0";
}

type Props = { searchParams: Promise<{ account?: string }> };

export default async function Home({ searchParams }: Props) {
  const deleted = (await searchParams).account === "deleted";
  // Yearly is only sold through in-page checkout, so only show it when it's on sale.
  const annual = annualPlanAvailable();
  const [amount, per] = PRO_PRICE_LABEL.split("/");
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
    <>
      <script
        type="application/ld+json"
        // Static, server-built JSON; "<" is escaped so it can't close the tag.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <main id="content" className="home-wrap">
      {deleted && (
        <p className="notice ok-notice" role="status" style={{ maxWidth: 1160, margin: "24px auto 0" }}>
          Your account and its data have been deleted. Remember to remove the connector in Claude&rsquo;s settings.
        </p>
      )}
      <div className="home">
        <div>
          <div className="status">
            <span className="dot" aria-hidden />
            <span>
              <strong>Free to use</strong> · works wherever you use Claude
            </span>
          </div>
          <h1 className="headline">
            <span>Your Apple apps,</span>
            <span>
              run by <em>Claude.</em>
            </span>
            <span>Just ask.</span>
          </h1>
          <p className="lede">
            A Claude connector for Apple Calendar, Reminders, Notes and Contacts, on any device you use Claude.
          </p>
          <div className="actions">
            <Link href="/sign-in" className="btn btn-primary btn-lg">
              Get Started{" "}
              <span className="arrow" aria-hidden>
                →
              </span>
            </Link>
          </div>
        </div>

        <div className="app-cards">
          <h2 className="sr-only">Apps it works with</h2>
          {APPS.map((a) => (
            <div key={a.name} className="app-card">
              <div className="app-icon" aria-hidden>
                {a.icon}
              </div>
              <div>
                <h3>{a.name}</h3>
                <p>{a.desc}</p>
              </div>
              <span className="pill">{a.tag}</span>
            </div>
          ))}
        </div>
      </div>

      <section className="plans" aria-labelledby="plans-title">
        <h2 id="plans-title" className="sr-only">
          Plans
        </h2>
        <div className="plan">
          <h3>Free</h3>
          <p className="plan-price">
            US$0 <span>forever</span>
          </p>
          <ul className="checklist">
            {FREE.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>
        <div className="plan plan-pro-card">
          <h3>
            Pro <span className="pill pill-accent">Most flexible</span>
          </h3>
          <p className="plan-price">
            {amount}{" "}
            <span>
              /{per ?? "month"}
              {annual ? ` · or ${PRO_ANNUAL_PRICE_LABEL}` : ""}
            </span>
          </p>
          <ul className="checklist">
            {PRO.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>
      </section>
      <p className="disclosure">
        Prices are in US dollars. Pro renews automatically every {annual ? "month or year" : "month"} until you cancel.
        You can cancel anytime in the billing portal, and Pro stays active until the end of the period you&rsquo;ve paid
        for. See the <Link href="/terms#billing">Terms of Service</Link>.
      </p>
      </main>
    </>
  );
}
