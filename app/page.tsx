import Link from "next/link";

export default function Home() {
  return (
    <main className="page">
      <section className="hero">
        <p className="eyebrow">Connector for Claude</p>
        <h1>Your Calendar, Reminders and Notes, handled by Claude.</h1>
        <p className="lede">
          Ask in plain words: &ldquo;Move my dentist appointment to Thursday at 4, remind me the day before, and jot the
          questions I want to ask in a note.&rdquo; Claude does the rest, from any device.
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

      <ul className="platforms">
        <li>claude.ai</li>
        <li>Mac &amp; Windows app</li>
        <li>iPhone</li>
        <li>iPad</li>
      </ul>

      <section className="grid-3">
        <div className="card feature">
          <h3>📅 Calendar</h3>
          <p>See what&rsquo;s coming up, add events with alerts, reschedule or cancel them. Connects straight to iCloud.</p>
        </div>
        <div className="card feature">
          <h3>✅ Reminders</h3>
          <p>Create to-dos with due dates and priorities, tick them off, or move them. Uses the Mac helper.</p>
        </div>
        <div className="card feature">
          <h3>📝 Notes</h3>
          <p>Search, read, write and append to notes in any folder. Uses the Mac helper.</p>
        </div>
      </section>

      <section>
        <h2>How it works</h2>
        <ol className="how">
          <li>
            <strong>Add the connector to Claude once.</strong> It follows your Claude account to every device.
          </li>
          <li>
            <strong>Calendar</strong> connects straight to iCloud with an app-specific password, so no Mac is needed.
          </li>
          <li>
            <strong>Reminders and Notes</strong> go through an optional helper on your Mac, because Apple has no online
            way in to them. iCloud syncs every change to your iPhone and iPad as usual.
          </li>
        </ol>
        <p className="muted">
          We never see your Apple ID password. App-specific passwords are stored encrypted and can be revoked anytime.
        </p>
      </section>
    </main>
  );
}
