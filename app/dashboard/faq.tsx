import CopyField from "@/components/copy-field";

export default function Faq({ connectorUrl }: { connectorUrl: string }) {
  const origin = new URL(connectorUrl).origin;

  return (
    <section className="faq">
      <h1>FAQ</h1>
      <p className="lede">Quick answers to common questions.</p>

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
        <p>Run this in Terminal on your Mac, then remove the connector in Claude&rsquo;s settings:</p>
        <CopyField value={`curl -fsSL ${origin}/agent/uninstall.sh | bash`} />
      </details>
      <details>
        <summary>What data do you keep?</summary>
        <p>
          Your email (sign-in itself is handled by Clerk), your time zone, and, if you connect iCloud, your Apple ID
          email and an encrypted app-specific password. Calendar requests are sent to iCloud as Claude makes them and
          aren&rsquo;t stored. Requests for the Mac helper wait in a short queue and are deleted after 7 days. See the{" "}
          <a href="/privacy">privacy policy</a> for details.
        </p>
      </details>
    </section>
  );
}
