import Link from "next/link";
import { CalendarIcon, NotesIcon, RemindersIcon } from "@/components/app-icons";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";
import { PRO_ANNUAL_PRICE_LABEL, PRO_PRICE_LABEL } from "@/lib/stripe";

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

export default function Home() {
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
    publisher: { "@type": "Organization", name: "RezPoint", url: "https://www.rezpoint.xyz/" },
    offers: [
      { "@type": "Offer", name: "Free", price: "0", priceCurrency: "USD" },
      { "@type": "Offer", name: "Pro (monthly)", price: priceNumber(PRO_PRICE_LABEL), priceCurrency: "USD" },
      { "@type": "Offer", name: "Pro (yearly)", price: priceNumber(PRO_ANNUAL_PRICE_LABEL), priceCurrency: "USD" },
    ],
  };
  return (
    <>
      <script
        type="application/ld+json"
        // Static, server-built JSON; "<" is escaped so it can't close the tag.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <main className="home">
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
      </main>

      <section className="plans" aria-label="Plans">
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
              /{per ?? "month"} · or {PRO_ANNUAL_PRICE_LABEL}
            </span>
          </p>
          <ul className="checklist">
            {PRO.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}
