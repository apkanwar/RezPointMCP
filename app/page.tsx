import Link from "next/link";
import { CalendarIcon, NotesIcon, RemindersIcon } from "@/components/app-icons";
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

export default function Home() {
  const [amount, per] = PRO_PRICE_LABEL.split("/");
  return (
    <>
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
