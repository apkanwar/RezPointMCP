import Link from "next/link";

const APPS = [
  { icon: "📅", bg: "#eff6ff", name: "Calendar", desc: "Add, move and cancel events.", tag: "iCloud" },
  { icon: "✅", bg: "#e6fffb", name: "Reminders", desc: "Create to-dos and tick them off.", tag: "Mac" },
  { icon: "📝", bg: "#f3e8ff", name: "Notes", desc: "Jot down, search and add to notes.", tag: "Mac" },
];

const PROMPTS = [
  "“What’s on my calendar tomorrow?”",
  "“Move my dentist appointment to Thursday at 4”",
  "“Remind me Friday to book a table”",
  "“Add eggs to my grocery list”",
  "“Start a note with ideas for Mom’s birthday”",
  "“Which reminders are overdue?”",
];

export default function Home() {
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
            <span>
              Just <span className="script">ask.</span>
            </span>
          </h1>
          <p className="lede">
            Connect Calendar, Reminders and Notes once. Then say what you need from your phone, tablet or computer.
          </p>
          <div className="actions">
            <Link href="/sign-up" className="btn btn-primary btn-lg">
              Get started free <span className="arrow" aria-hidden>→</span>
            </Link>
            <Link href="/setup" className="btn btn-lg">
              How it works
            </Link>
          </div>
        </div>

        <div className="app-cards">
          {APPS.map((a) => (
            <div key={a.name} className="app-card">
              <div className="app-icon" style={{ background: a.bg }} aria-hidden>
                {a.icon}
              </div>
              <div>
                <h3>{a.name}</h3>
                <p>{a.desc}</p>
              </div>
              <span className="pill">{a.tag}</span>
            </div>
          ))}
          <div className="stats">
            <div className="stat">
              <b>Free</b>
              <span>to get started</span>
            </div>
            <div className="stat">
              <b>5 min</b>
              <span>one-time setup</span>
            </div>
            <div className="stat">
              <b>Any</b>
              <span>device with Claude</span>
            </div>
          </div>
        </div>
      </main>

      <div className="prompt-strip" aria-label="Things you can ask">
        <div className="prompt-track">
          {[...PROMPTS, ...PROMPTS].map((p, i) => (
            <span key={i} aria-hidden={i >= PROMPTS.length || undefined}>
              {p}
            </span>
          ))}
        </div>
      </div>
    </>
  );
}
