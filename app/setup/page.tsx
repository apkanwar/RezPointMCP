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
      <p className="lede">Four steps. You only do this once.</p>

      <div className="card requirements">
        <h3>What you need</h3>
        <ul>
          <li>A Mac signed in to your iCloud account, with Calendar, Reminders and Notes set up.</li>
          <li>A Claude plan that lets you add custom connectors.</li>
          <li>About 5 minutes.</li>
        </ul>
      </div>

      <ol className="steps">
        <li className="step">
          <div className="step-num">1</div>
          <div className="step-body">
            <h2>Create your free account</h2>
            <p>Sign up with your email and a password. This is the account you&rsquo;ll use to approve Claude later.</p>
            <Link href="/signup?next=/dashboard" className="btn btn-primary">
              Create account
            </Link>
            <p className="hint">
              Already have one? <Link href="/login?next=/dashboard">Sign in</Link>.
            </p>
          </div>
        </li>

        <li className="step">
          <div className="step-num">2</div>
          <div className="step-body">
            <h2>Install the helper on your Mac</h2>
            <p>The helper runs quietly in the background and makes the changes Claude asks for.</p>
            <ol className="substeps">
              <li>
                On your Mac, open your <Link href="/dashboard">dashboard</Link> and click <strong>Get install command</strong>
                , then <strong>Copy</strong>.
              </li>
              <li>
                Open <strong>Terminal</strong>: press <kbd>⌘</kbd> + <kbd>Space</kbd>, type <em>Terminal</em>, and press{" "}
                <kbd>Return</kbd>.
              </li>
              <li>
                Paste the command (<kbd>⌘</kbd> + <kbd>V</kbd>) and press <kbd>Return</kbd>.
              </li>
              <li>
                Your Mac will ask three times whether <em>&ldquo;osascript&rdquo;</em> may control Calendar, Reminders
                and Notes. Click <strong>OK</strong> each time.
              </li>
            </ol>
            <p className="hint">
              Your dashboard switches to <span className="pill pill-ok">Mac connected</span> within a few seconds.
            </p>
          </div>
        </li>

        <li className="step">
          <div className="step-num">3</div>
          <div className="step-body">
            <h2>Add the connector in Claude</h2>
            <ol className="substeps">
              <li>
                In Claude (web or desktop app), open <strong>Settings → Connectors</strong>.
              </li>
              <li>
                Click <strong>Add custom connector</strong>.
              </li>
              <li>
                Name it <strong>Apple</strong> and paste this URL:
                <CopyField value={connectorUrl} />
              </li>
              <li>
                Click <strong>Add</strong>, then <strong>Connect</strong>. A window opens: sign in with the account from
                step 1 and click <strong>Allow</strong>.
              </li>
            </ol>
          </div>
        </li>

        <li className="step">
          <div className="step-num">4</div>
          <div className="step-body">
            <h2>Try it</h2>
            <p>Start a new chat, make sure the Apple connector is switched on in the tools menu, then ask something like:</p>
            <ul className="examples">
              <li>&ldquo;What&rsquo;s on my calendar tomorrow?&rdquo;</li>
              <li>&ldquo;Add lunch with Sam on Friday at noon and remind me Thursday to book a table.&rdquo;</li>
              <li>&ldquo;Make a note called Trip ideas with a packing list for a weekend in Montreal.&rdquo;</li>
              <li>&ldquo;Which reminders are overdue? Mark the grocery one as done.&rdquo;</li>
            </ul>
          </div>
        </li>
      </ol>

      <section className="faq" id="troubleshooting">
        <h2>Troubleshooting</h2>
        <details>
          <summary>Claude says my Mac is offline</summary>
          <p>
            The helper only works while your Mac is on, awake and logged in. Requests wait up to 10 minutes for your Mac.
            Check the status on your <Link href="/dashboard">dashboard</Link>. If it stays offline, run the install
            command again.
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
            Your email, a hashed password, and a short-lived queue of the requests Claude makes and their results, which
            are deleted after 7 days. Your calendars, reminders and notes stay on your Mac and in your iCloud account.
          </p>
        </details>
      </section>
    </main>
  );
}
