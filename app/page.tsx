import Link from "next/link";

const APPS = [
  { icon: "📅", tone: "blue", name: "Calendar", desc: "Add, move and cancel events.", tag: "iCloud" },
  { icon: "✅", tone: "teal", name: "Reminders", desc: "Create to-dos and tick them off.", tag: "Mac" },
  { icon: "📝", tone: "violet", name: "Notes", desc: "Jot down, search and add to notes.", tag: "Mac" },
];

export default function Home() {
  return (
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
            Get Started <span className="arrow" aria-hidden>→</span>
          </Link>
          <Link href="/dashboard" className="btn btn-lg">
            Setup Guide
          </Link>
        </div>
      </div>

      <div className="app-cards">
        {APPS.map((a) => (
          <div key={a.name} className="app-card">
            <div className={`app-icon tone-${a.tone}`} aria-hidden>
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
  );
}
