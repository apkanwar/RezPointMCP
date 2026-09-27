import Link from "next/link";
import { headers } from "next/headers";
import CopyField from "@/components/copy-field";
import { originFromHeaders } from "@/lib/http";
import { MCP_PATH } from "@/lib/oauth";

export const metadata = { title: "Setup guide" };

export default async function SetupPage() {
  const connectorUrl = `${originFromHeaders(await headers())}${MCP_PATH}`;

  return (
    <main className="page">
      <p className="eyebrow">Setup guide · about 5 minutes</p>
      <h1>Connect Claude to your Apple apps</h1>
      <p className="lede">Four steps, done once. After that it works from every device you use Claude on.</p>

      <div className="card requirements">
        <h3>What you need</h3>
        <ul>
          <li>An Apple ID that uses iCloud Calendar. Two-factor authentication must be on, which is the default.</li>
          <li>A Claude plan that lets you add custom connectors.</li>
          <li>
            <em>Optional:</em> a Mac, if you also want Reminders and Notes.
          </li>
        </ul>
        <p className="hint">Once set up, it works in Claude everywhere:</p>
        <ul className="platforms">
          <li>claude.ai in any browser</li>
          <li>Claude for Mac &amp; Windows</li>
          <li>Claude for iPhone</li>
          <li>Claude for iPad</li>
        </ul>
      </div>

      <ol className="steps">
        <li className="step">
          <div className="step-num">1</div>
          <div className="step-body">
            <h2>Create your free account</h2>
            <p>
              Sign up with your email (we&rsquo;ll send a code to verify it). This is the account
              you&rsquo;ll use to approve Claude later.
            </p>
            <Link href="/sign-up" className="btn btn-primary">
              Create account
            </Link>
            <p className="hint">
              Already have one? <Link href="/sign-in">Sign in</Link>.
            </p>
          </div>
        </li>

        <li className="step">
          <div className="step-num">2</div>
          <div className="step-body">
            <h2>Connect your Apple account</h2>
            <p>On your dashboard, pick one or both of these:</p>

            <div className="option">
              <div className="option-head">
                <h3>iCloud Calendar</h3>
                <span className="pill pill-accent">Recommended · no Mac needed</span>
              </div>
              <ol className="substeps">
                <li>
                  Go to{" "}
                  <a href="https://account.apple.com/account/manage" target="_blank" rel="noreferrer">
                    account.apple.com
                  </a>
                  , sign in, and open <strong>Sign-In and Security → App-Specific Passwords</strong>. This works from
                  any device, including your iPhone.
                </li>
                <li>
                  Click <strong>+</strong>, name it <em>Claude</em>, and copy the password it shows (like{" "}
                  <code>abcd-efgh-ijkl-mnop</code>).
                </li>
                <li>
                  On your <Link href="/dashboard">dashboard</Link>, enter your Apple ID email and that password, then
                  click <strong>Connect iCloud Calendar</strong>.
                </li>
              </ol>
              <p className="hint">
                An app-specific password can&rsquo;t sign in to your Apple ID or change your account. You can revoke it
                anytime at account.apple.com.
              </p>
            </div>

            <div className="option">
              <div className="option-head">
                <h3>Mac helper</h3>
                <span className="pill">Optional · adds Reminders &amp; Notes</span>
              </div>
              <p className="muted">
                Apple doesn&rsquo;t offer an online way in to Reminders or Notes, so these go through a small helper on
                a Mac signed in to your iCloud. Changes still sync to your iPhone and iPad as usual.
              </p>
              <ol className="substeps">
                <li>
                  On the Mac, open your <Link href="/dashboard">dashboard</Link>, click <strong>Get install command</strong>
                  , then <strong>Copy</strong>.
                </li>
                <li>
                  Open <strong>Terminal</strong>: press <kbd>⌘</kbd> + <kbd>Space</kbd>, type <em>Terminal</em>, and
                  press <kbd>Return</kbd>. Paste the command and press <kbd>Return</kbd>.
                </li>
                <li>
                  Click <strong>OK</strong> each time your Mac asks whether <em>&ldquo;osascript&rdquo;</em> may control
                  Calendar, Reminders and Notes.
                </li>
              </ol>
            </div>
          </div>
        </li>

        <li className="step">
          <div className="step-num">3</div>
          <div className="step-body">
            <h2>Add the connector in Claude</h2>
            <ol className="substeps">
              <li>
                Open Claude at <strong>claude.ai</strong> or in the desktop app, then go to{" "}
                <strong>Settings → Connectors</strong>.
              </li>
              <li>
                Click <strong>Add custom connector</strong>.
              </li>
              <li>
                Name it <strong>RezPointMCP</strong> and paste this URL:
                <CopyField value={connectorUrl} />
              </li>
              <li>
                Click <strong>Add</strong>, then <strong>Connect</strong>. A window opens: sign in with the account from
                step 1 and click <strong>Allow</strong>.
              </li>
            </ol>
            <p className="hint">
              You only add it once. It then appears in Claude on your iPhone and iPad too, under the same Claude account.
            </p>
          </div>
        </li>

        <li className="step">
          <div className="step-num">4</div>
          <div className="step-body">
            <h2>Try it</h2>
            <p>Start a new chat, make sure the RezPointMCP connector is switched on in the tools menu, then ask something like:</p>
            <ul className="examples">
              <li>&ldquo;What&rsquo;s on my calendar tomorrow?&rdquo;</li>
              <li>&ldquo;Add lunch with Sam on Friday at noon and remind me Thursday to book a table.&rdquo;</li>
              <li>&ldquo;Move my dentist appointment to Thursday at 4pm.&rdquo;</li>
              <li>
                With the Mac helper: &ldquo;Which reminders are overdue? Mark the grocery one as done.&rdquo;
              </li>
            </ul>
          </div>
        </li>
      </ol>

      <section className="faq" id="troubleshooting">
        <h2>Troubleshooting</h2>
        <details>
          <summary>Does it work on my iPhone and iPad?</summary>
          <p>
            Yes. Add the connector once, and it works in the Claude app on iPhone and iPad too. With iCloud Calendar
            connected, calendar requests go straight to iCloud and don&rsquo;t need a Mac at all.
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
            Use an <strong>app-specific password</strong> from account.apple.com, not your normal Apple ID password.
            Make sure the email is your Apple ID. If you recently revoked the password, create a new one and reconnect.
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
            change instead of adding a second one. You can also cancel waiting changes from your{" "}
            <Link href="/dashboard">dashboard</Link>. Calendar isn&rsquo;t affected if you connected iCloud.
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
            Click <strong>Get install command</strong> on your dashboard again and run it on the new Mac. The old Mac is
            disconnected automatically.
          </p>
        </details>
        <details>
          <summary>How do I uninstall?</summary>
          <p>Run this in Terminal on your Mac, then remove the connector in Claude&rsquo;s settings:</p>
          <CopyField value={`curl -fsSL ${connectorUrl.replace(MCP_PATH, "")}/agent/uninstall.sh | bash`} />
        </details>
        <details>
          <summary>What data do you keep?</summary>
          <p>
            Your email (sign-in itself is handled by Clerk), your time zone, and, if you connect iCloud, your Apple ID email and an
            encrypted app-specific password. Calendar requests are sent to iCloud as Claude makes them and aren&rsquo;t
            stored. Requests for the Mac helper wait in a short queue and are deleted after 7 days. Your calendars,
            reminders and notes stay in your iCloud account.
          </p>
        </details>
      </section>
    </main>
  );
}
