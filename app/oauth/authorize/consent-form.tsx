import Link from "next/link";
import { CalendarIcon, ContactsIcon, NotesIcon, RemindersIcon } from "@/components/app-icons";

/** The OAuth consent screen: what the app will be able to do, and Allow / Cancel. */
export default function ConsentForm({
  clientName,
  email,
  returnTo,
  needsSetup,
  params,
}: {
  clientName: string;
  email: string;
  returnTo: string;
  needsSetup: boolean;
  params: [string, string][];
}) {
  return (
    <form className="card consent" action="/oauth/authorize/decision" method="post">
      <h1>Allow {clientName} to use your Apple apps?</h1>
      <p className="muted">
        Signed in as {email} · you&rsquo;ll return to <strong>{returnTo}</strong>
      </p>
      <p>{clientName} will be able to:</p>
      <ul className="perms">
        <li>
          <span className="app-glyph" aria-hidden>
            <CalendarIcon />
          </span>
          See, add, change and delete Calendar events, and send invitations
        </li>
        <li>
          <span className="app-glyph" aria-hidden>
            <ContactsIcon />
          </span>
          Look up, add and update Contacts
        </li>
        <li>
          <span className="app-glyph" aria-hidden>
            <RemindersIcon />
          </span>
          See, add, complete and delete Reminders
        </li>
        <li>
          <span className="app-glyph" aria-hidden>
            <NotesIcon />
          </span>
          Search, read, write and delete Notes
        </li>
      </ul>
      <p className="small muted">
        {clientName} receives the results of what it asks for, such as event details, contact details and note text,
        and handles them under its own privacy policy.
      </p>
      {needsSetup && (
        <p className="notice">
          You haven&rsquo;t connected iCloud or a Mac yet. You can allow access now and{" "}
          <Link href="/dashboard" target="_blank">
            finish setup
          </Link>{" "}
          afterwards.
        </p>
      )}
      {params.map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <div className="actions">
        <button type="submit" name="decision" value="deny" className="btn">
          Cancel
        </button>
        <button type="submit" name="decision" value="allow" className="btn btn-primary">
          Allow
        </button>
      </div>
      <p className="hint">You can disconnect at any time from your dashboard.</p>
    </form>
  );
}
