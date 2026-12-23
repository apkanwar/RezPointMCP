import CopyField from "@/components/copy-field";

export default function Faq({ connectorUrl }: { connectorUrl: string }) {
  const origin = new URL(connectorUrl).origin;

  return (
    <section className="faq">
      <h1>FAQ</h1>

      <details>
        <summary>Does it work on my iPhone and iPad?</summary>
        <p>
          Yes. Add the connector once, and it works in the Claude app on iPhone and iPad too. With iCloud Calendar
          connected, calendar requests go straight to iCloud and don&rsquo;t need a Mac at all.
        </p>
      </details>
      <details>
        <summary>I signed in with Apple. Why do I still need an app-specific password?</summary>
        <p>
          Sign in with Apple only tells us your name and email. It doesn&rsquo;t give any app access to your
          calendars. Apple only allows that with an app-specific password, which you can revoke anytime at
          account.apple.com.
        </p>
      </details>
      <details>
        <summary>Can Claude invite people to events?</summary>
        <p>
          Yes, with iCloud connected. Say &ldquo;invite Sam and priya@example.com to lunch on Friday&rdquo;. Claude finds
          Sam&rsquo;s email in your iCloud Contacts (and asks you if there&rsquo;s more than one match), then iCloud
          emails the invitations from your Apple ID.
        </p>
      </details>
      <details>
        <summary>Can Claude find a time when I&rsquo;m free?</summary>
        <p>
          Ask &ldquo;when am I free for an hour on Thursday?&rdquo; or &ldquo;find 30 minutes next week for a call&rdquo;.
          Claude checks all your calendars during working hours (9 to 6 on weekdays unless you say otherwise).
          All-day events like birthdays don&rsquo;t count as busy.
        </p>
      </details>
      <details>
        <summary>Can Claude add repeating events and reminders?</summary>
        <p>
          Yes. Say &ldquo;team sync every Monday at 10&rdquo;, &ldquo;pay rent on the 1st of every month&rdquo; or
          &ldquo;water the plants every 3 days until June&rdquo;. Repeating reminders need a due date, an up-to-date Mac
          helper (reinstall it from Setup if Claude says it&rsquo;s too old), and full access to Reminders for
          &ldquo;RezPoint Helper&rdquo; in System Settings → Privacy &amp; Security → Reminders.
        </p>
      </details>
      <details>
        <summary>Can Claude make checklists in Notes?</summary>
        <p>
          Yes, once you&rsquo;ve followed &ldquo;Add checklists to Notes&rdquo; in Setup. It adds a shortcut called
          RezPoint Checklist to the Shortcuts app on your Mac, because Apple only lets shortcuts make checklists. Then
          say &ldquo;make a packing checklist in Notes&rdquo; or &ldquo;add eggs to my grocery checklist&rdquo;. What
          you&rsquo;ve already ticked off stays ticked.
        </p>
      </details>
      <details>
        <summary>How do I undo something Claude changed?</summary>
        <p>
          The Activity tab lists every change. On Pro you can undo calendar changes there, or just tell Claude
          &ldquo;undo that&rdquo;: added events are removed, edited ones go back to how they were, and deleted ones come
          back. On Free, ask Claude to make the opposite change instead.
        </p>
      </details>
      <details>
        <summary>Is there a limit on the Free plan?</summary>
        <p>
          Free includes 200 changes a month (adding, editing or deleting events, reminders, notes and contacts).
          Looking things up is always free and unlimited. The count resets on the 1st of each month. Pro has no limit.
        </p>
      </details>
      <details>
        <summary>Why do Reminders and Notes need a Mac?</summary>
        <p>
          Apple syncs Reminders and Notes through a private system with no public access for other apps. A Mac signed
          in to your iCloud can change them locally, and iCloud then syncs the changes to your other devices. Calendar
          uses the open CalDAV standard, so it can connect directly.
        </p>
      </details>
      <details>
        <summary>iCloud says my password is wrong</summary>
        <p>
          Use an <strong>app-specific password</strong> from account.apple.com, not your normal Apple ID password. Make
          sure the email is your Apple ID. If you recently revoked the password, create a new one and reconnect.
        </p>
      </details>
      <details>
        <summary>What happens to Reminders and Notes when my Mac is off?</summary>
        <p>
          Your changes wait in a queue and run automatically, in order, a few seconds after your Mac is back online. On
          the Free plan they wait up to 24 hours; on Pro they wait until your Mac is back, however long that takes.
        </p>
        <p>
          You can change waiting items before they run. Ask Claude &ldquo;what&rsquo;s on my list?&rdquo; and it shows
          what&rsquo;s queued; then say, for example, &ldquo;make that 6am reminder 7am&rdquo; and it edits the waiting
          change instead of adding a second one. You can also cancel waiting changes in the Queue tab.
        </p>
      </details>
      <details>
        <summary>I clicked &ldquo;Don&rsquo;t Allow&rdquo; on a permission prompt</summary>
        <p>
          Open <strong>System Settings → Privacy &amp; Security → Automation</strong>, find <em>osascript</em>, and
          switch on Calendar, Reminders and Notes.
        </p>
      </details>
      <details>
        <summary>I don&rsquo;t see &ldquo;Add custom connector&rdquo; in Claude</summary>
        <p>
          Custom connectors depend on your Claude plan. On Team and Enterprise plans an owner may need to add the
          connector for the organization first.
        </p>
      </details>
      <details>
        <summary>Moving to a new Mac</summary>
        <p>
          In the Setup tab, click <strong>Reinstall or move to another Mac</strong> and run the new command on the new
          Mac. The old Mac is disconnected automatically.
        </p>
      </details>
      <details>
        <summary>How do I uninstall?</summary>
        <p>
          Run this in Terminal on your Mac. It removes the Mac helper and its macOS permissions. Then remove the
          connector in Claude&rsquo;s settings and, if you added it, RezPoint Checklist in the Shortcuts app:
        </p>
        <CopyField value={`curl -fsSL ${origin}/agent/uninstall.sh | bash`} />
      </details>
      <details>
        <summary>What data do you keep?</summary>
        <p>
          Your email (sign-in itself is handled by Clerk), your time zone and, if you connect iCloud, your Apple ID
          email and an encrypted app-specific password. Your calendars, reminders, notes and contacts stay in iCloud
          and on your Mac. We keep a 30-day record of the changes Claude makes (for your Activity tab and undo), and
          Mac helper requests with their results until 7 days after they finish (lookups for 1 day). See the{" "}
          <a href="/privacy">privacy policy</a> for the full list.
        </p>
      </details>
      <details>
        <summary>How do I delete my account?</summary>
        <p>
          Open the account menu (your picture, top right), choose <strong>Settings</strong>, then{" "}
          <strong>Delete account</strong>. It removes your account, iCloud connection, activity, queue and connected
          apps straight away, and signs you out. If you&rsquo;re on Pro, cancel your subscription in the billing portal
          first. Remove the connector in Claude and uninstall the Mac helper as well (see above).
        </p>
      </details>
    </section>
  );
}
