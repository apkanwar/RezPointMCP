import Link from "next/link";

export default function Home() {
  return (
    <main className="page">
      <section className="hero">
        <p className="eyebrow">Connector for Claude</p>
        <h1>Your Calendar, Reminders and Notes, handled by Claude.</h1>
        <p className="lede">
          Ask in plain words: &ldquo;Move my dentist appointment to Thursday at 4, remind me the day before, and jot the
          questions I want to ask in a note.&rdquo; Claude does the rest, on your own Mac.
        </p>
        <div className="actions">
          <Link href="/signup?next=/dashboard" className="btn btn-primary">
            Get started, it&rsquo;s free
          </Link>
          <Link href="/setup" className="btn">
            See how setup works
          </Link>
        </div>
      </section>

      <section className="grid-3">
        <div className="card feature">
          <h3>📅 Calendar</h3>
          <p>See what&rsquo;s coming up, add events with alerts, reschedule or cancel them.</p>
        </div>
        <div className="card feature">
          <h3>✅ Reminders</h3>
          <p>Create to-dos with due dates and priorities, tick them off, or move them between lists.</p>
        </div>
        <div className="card feature">
          <h3>📝 Notes</h3>
          <p>Search, read, write and append to notes in any folder.</p>
        </div>
      </section>

      <section>
        <h2>How it works</h2>
        <ol className="how">
          <li>
            <strong>Claude</strong> sends your request to this connector after you sign in once.
          </li>
          <li>
            <strong>A small helper on your Mac</strong> picks it up and makes the change in Calendar, Reminders or
            Notes, the same way you would.
          </li>
          <li>
            <strong>iCloud</strong> syncs it to your iPhone and iPad as usual.
          </li>
        </ol>
        <p className="muted">
          Your calendars and notes stay on your Mac. We only pass along each request and its result, and delete them
          after 7 days.
        </p>
      </section>
    </main>
  );
}
