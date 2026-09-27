"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import CopyField from "@/components/copy-field";
import { prettyWhen } from "@/lib/actions";
import type { Overview, QueueItem } from "@/lib/session";

type Status = Overview & { agent_online: boolean; queue: QueueItem[] };

function ago(iso: string | null) {
  if (!iso) return "never";
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString();
}

function until(iso: string) {
  const s = Math.round((Date.parse(iso) - Date.now()) / 1000);
  if (s <= 60) return "in under a minute";
  if (s < 3600) return `in ${Math.round(s / 60)} min`;
  return `in ${Math.round(s / 3600)} h`;
}

async function call(url: string, method: string) {
  const res = await fetch(url, { method });
  const body = await res.json().catch(() => ({}));
  if (res.status === 401) window.location.assign("/sign-in?redirect_url=%2Fdashboard");
  if (!res.ok) throw new Error(body.error ?? "Something went wrong");
  return body;
}

type Billing = { upgradeUrl: string | null; portalUrl: string | null; priceLabel: string; justUpgraded: boolean };

export default function Dashboard({
  initial,
  connectorUrl,
  billing,
}: {
  initial: Status;
  connectorUrl: string;
  billing: Billing;
}) {
  const [status, setStatus] = useState<Status>(initial);
  const [installCommand, setInstallCommand] = useState<string | null>(null);
  const [personalUrl, setPersonalUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Poll so the checklist ticks itself off as the user completes steps.
  useEffect(() => {
    let stop = false;
    const tick = async () => {
      try {
        const s = await call("/api/account/status", "GET");
        if (!stop) setStatus(s);
      } catch {
        // keep last known status
      }
    };
    const id = setInterval(tick, 5000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, []);

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  const macDone = status.agent_online;
  const icloudDone = !!status.icloud_apple_id;
  const appleDone = icloudDone || macDone;
  const claudeDone = status.connections.length > 0;
  const info = status.agent_info;
  // A Mac has actually checked in with the current or a previous token.
  const macInstalled = status.agent_configured && !!status.agent_last_seen;

  return (
    <>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <ol className="steps">
        <li className="step done">
          <div className="step-num">✓</div>
          <div className="step-body">
            <h2>Account created</h2>
            <p className="muted">You&rsquo;re signed in as {status.email}.</p>
          </div>
        </li>

        <li className={appleDone ? "step done" : "step"}>
          <div className="step-num">{appleDone ? "✓" : "2"}</div>
          <div className="step-body">
            <div className="step-title">
              <h2>Connect your Apple account</h2>
              {appleDone && <span className="pill pill-ok">Connected</span>}
            </div>
            <p className="muted">
              Choose one or both. Once connected, Claude can use it from your Mac, PC, iPhone, iPad or the web.
            </p>

            <div className="option">
              <div className="option-head">
                <h3>iCloud Calendar</h3>
                <span className="pill pill-accent">Recommended · no Mac needed</span>
                {icloudDone && <span className="pill pill-ok">Connected</span>}
              </div>
              {icloudDone ? (
                <div className="row-between">
                  <p className="muted">
                    Connected as <strong>{status.icloud_apple_id}</strong>. Claude can read and change your calendars
                    from anywhere.
                  </p>
                  <button
                    type="button"
                    className="btn btn-small btn-danger"
                    disabled={busy === "icloud-off"}
                    onClick={() =>
                      run("icloud-off", async () => {
                        if (!confirm("Disconnect iCloud Calendar?")) return;
                        await call("/api/account/icloud", "DELETE");
                        setStatus((s) => ({ ...s, icloud_apple_id: null, icloud_connected_at: null }));
                      })
                    }
                  >
                    Disconnect
                  </button>
                </div>
              ) : (
                <ICloudForm
                  onConnected={(appleId, timeZone) =>
                    setStatus((s) => ({
                      ...s,
                      icloud_apple_id: appleId,
                      icloud_connected_at: new Date().toISOString(),
                      time_zone: timeZone,
                    }))
                  }
                />
              )}
            </div>

            <div className="option">
              <div className="option-head">
                <h3>Mac helper</h3>
                <span className="pill">Optional · adds Reminders &amp; Notes</span>
                {macDone ? (
                  <span className="pill pill-ok">Mac connected</span>
                ) : macInstalled ? (
                  <span className="pill pill-warn">Offline · last seen {ago(status.agent_last_seen)}</span>
                ) : null}
              </div>
              <p className="muted">
                Apple doesn&rsquo;t offer an online way in to Reminders or Notes, so a small helper on a Mac signed in to
                your iCloud does it. It also handles Calendar if you skip iCloud above.
              </p>
              {macDone && info && (
                <p className="muted small">
                  {info.computer ?? "Your Mac"}
                  {info.macos ? ` · macOS ${info.macos}` : ""} · checked in {ago(status.agent_last_seen)}
                </p>
              )}
              {!installCommand ? (
                <button
                  type="button"
                  className="btn btn-small"
                  disabled={busy === "agent"}
                  onClick={() =>
                    run("agent", async () => {
                      if (
                        macInstalled &&
                        !confirm("This creates a new install command and disconnects the Mac using the current one. Continue?")
                      ) {
                        return;
                      }
                      const body = await call("/api/account/agent-token", "POST");
                      setInstallCommand(body.install_command);
                    })
                  }
                >
                  {busy === "agent" ? "Creating…" : macInstalled ? "Reinstall or move to another Mac" : "Get install command"}
                </button>
              ) : (
                <>
                  <ol className="substeps">
                    <li>
                      Copy this command. It contains a private key, so don&rsquo;t share it.
                      <CopyField value={installCommand} multiline />
                    </li>
                    <li>
                      On your Mac, open <strong>Terminal</strong> (<kbd>⌘</kbd> + <kbd>Space</kbd>, type{" "}
                      <em>Terminal</em>, press <kbd>Return</kbd>), paste the command and press <kbd>Return</kbd>.
                    </li>
                    <li>
                      Click <strong>OK</strong> when your Mac asks if &ldquo;osascript&rdquo; may control Calendar,
                      Reminders and Notes.
                    </li>
                  </ol>
                  <p className="hint">
                    {macDone ? "Your Mac is connected." : "Waiting for your Mac… this page updates automatically."}
                  </p>
                </>
              )}
            </div>

            <TimeZoneRow
              value={status.time_zone}
              macZone={typeof info?.timeZone === "string" ? info.timeZone : null}
              onSaved={(tz) => setStatus((s) => ({ ...s, time_zone: tz }))}
            />
          </div>
        </li>

        <li className={claudeDone ? "step done" : "step"}>
          <div className="step-num">{claudeDone ? "✓" : "3"}</div>
          <div className="step-body">
            <div className="step-title">
              <h2>Add the connector in Claude</h2>
              {claudeDone ? <span className="pill pill-ok">Claude connected</span> : <span className="pill">Not connected yet</span>}
            </div>
            <ol className="substeps">
              <li>
                In Claude, open <strong>Settings → Connectors</strong> and click <strong>Add custom connector</strong>.
              </li>
              <li>
                Name it <strong>RezPointMCP</strong> and paste this URL:
                <CopyField value={connectorUrl} />
              </li>
              <li>
                Click <strong>Add</strong>, then <strong>Connect</strong>, and approve with this account.
              </li>
            </ol>
          </div>
        </li>

        <li className={appleDone && claudeDone ? "step done" : "step"}>
          <div className="step-num">4</div>
          <div className="step-body">
            <h2>Try it</h2>
            <p>
              In a new Claude chat on any device (claude.ai, the desktop app, or the iPhone/iPad app) with the Apple
              connector switched on, ask:
            </p>
            <ul className="examples">
              <li>&ldquo;What&rsquo;s on my calendar this week?&rdquo;</li>
              <li>&ldquo;Move my dentist appointment to Thursday at 4pm.&rdquo;</li>
              {macInstalled && <li>&ldquo;Remind me to call the bank tomorrow at 10am.&rdquo;</li>}
              {macInstalled && <li>&ldquo;Add a note called Groceries with milk, eggs and coffee.&rdquo;</li>}
            </ul>
            <p className="hint">
              Stuck? See the <Link href="/setup#troubleshooting">troubleshooting tips</Link>.
            </p>
          </div>
        </li>
      </ol>

      <PlanCard status={status} billing={billing} />

      <section>
        <div className="step-title">
          <h2>Waiting for your Mac</h2>
          <span className={status.plan === "pro" ? "pill pill-accent" : "pill"}>
            {status.plan === "pro" ? "Pro · waits until your Mac is back" : "Free · waits up to 24 hours"}
          </span>
        </div>
        {status.queue.length === 0 ? (
          <p className="muted">
            Nothing waiting. When your Mac is off, new Reminders and Notes changes appear here until it&rsquo;s back.
          </p>
        ) : (
          <>
            <p className="muted">
              These changes run as soon as your Mac is online. To change one, just ask Claude, for example
              &ldquo;make that 6am reminder 7am&rdquo;, and it edits the waiting change instead of adding another.
            </p>
            <ul className="list">
              {status.queue.map((q) => (
                <li key={q.id} className="list-row">
                  <div>
                    <strong>{q.summary}</strong>
                    <div className="muted small">
                      Queued {ago(q.queued_at)}
                      {q.edited_at ? ` · edited ${ago(q.edited_at)}` : ""}
                      {q.expires_at ? ` · expires ${until(q.expires_at)}` : " · never expires"}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-small btn-danger"
                    disabled={busy === q.id}
                    onClick={() =>
                      run(q.id, async () => {
                        await call(`/api/account/queue/${q.id}`, "DELETE");
                        setStatus((s) => ({ ...s, queue: s.queue.filter((x) => x.id !== q.id) }));
                      })
                    }
                  >
                    Cancel
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}

      </section>

      <section>
        <h2>Connected apps</h2>
        {status.connections.length === 0 ? (
          <p className="muted">No apps connected yet.</p>
        ) : (
          <ul className="list">
            {status.connections.map((c) => (
              <li key={c.id} className="list-row">
                <div>
                  <strong>{c.client}</strong>
                  <div className="muted small">
                    Connected {ago(c.connected_at)} · last used {ago(c.last_used_at)}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-small btn-danger"
                  disabled={busy === c.id}
                  onClick={() =>
                    run(c.id, async () => {
                      await call(`/api/account/connections/${c.id}`, "DELETE");
                      setStatus((s) => ({ ...s, connections: s.connections.filter((x) => x.id !== c.id) }));
                    })
                  }
                >
                  Disconnect
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <details className="advanced">
        <summary>Advanced: use with other MCP apps</summary>
        <p className="muted">
          For MCP clients that can&rsquo;t sign in with OAuth, you can create a private connector URL. Anyone with this
          URL can use your connector, so keep it secret.
        </p>
        {personalUrl && <CopyField value={personalUrl} multiline />}
        <div className="actions">
          <button
            type="button"
            className="btn btn-small"
            disabled={busy === "personal"}
            onClick={() =>
              run("personal", async () => {
                const body = await call("/api/account/personal-token", "POST");
                setPersonalUrl(body.url);
                setStatus((s) => ({ ...s, personal_token_configured: true }));
              })
            }
          >
            {status.personal_token_configured ? "Create a new private URL" : "Create private URL"}
          </button>
          {status.personal_token_configured && (
            <button
              type="button"
              className="btn btn-small btn-danger"
              disabled={busy === "personal-off"}
              onClick={() =>
                run("personal-off", async () => {
                  await call("/api/account/personal-token", "DELETE");
                  setPersonalUrl(null);
                  setStatus((s) => ({ ...s, personal_token_configured: false }));
                })
              }
            >
              Turn off private URL
            </button>
          )}
        </div>
      </details>
    </>
  );
}

function ICloudForm({ onConnected }: { onConnected: (appleId: string, timeZone: string) => void }) {
  const [appleId, setAppleId] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string[] | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    try {
      const res = await fetch("/api/account/icloud", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ apple_id: appleId, password, time_zone: browserZone }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "Something went wrong");
      setDone(body.calendars ?? []);
      setPassword("");
      onConnected(appleId, browserZone);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  if (done) return <p className="muted">Connected. Found {done.length} calendar{done.length === 1 ? "" : "s"}: {done.join(", ")}.</p>;

  return (
    <form onSubmit={submit}>
      <p>For your security, Apple requires an <strong>app-specific password</strong> (not your normal password):</p>
      <ol className="substeps">
        <li>
          Go to{" "}
          <a href="https://account.apple.com/account/manage" target="_blank" rel="noreferrer">
            account.apple.com
          </a>{" "}
          and sign in.
        </li>
        <li>
          Open <strong>Sign-In and Security → App-Specific Passwords</strong>.
        </li>
        <li>
          Click <strong>+</strong>, name it <em>Claude</em>, and copy the password it shows (like{" "}
          <code>abcd-efgh-ijkl-mnop</code>).
        </li>
      </ol>
      <div className="form-grid">
        <div>
          <label htmlFor="apple-id">Apple ID email</label>
          <input
            id="apple-id"
            type="email"
            autoComplete="username"
            value={appleId}
            onChange={(e) => setAppleId(e.target.value)}
            placeholder="you@icloud.com"
            required
          />
        </div>
        <div>
          <label htmlFor="asp">App-specific password</label>
          <input
            id="asp"
            type="password"
            autoComplete="off"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="abcd-efgh-ijkl-mnop"
            required
          />
        </div>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="btn btn-primary" disabled={busy} style={{ marginTop: 14 }}>
        {busy ? "Checking with iCloud…" : "Connect iCloud Calendar"}
      </button>
      <p className="hint">
        We check it with iCloud, then store it encrypted. It only works for calendars, contacts and mail (never your
        Apple ID itself), and you can revoke it anytime at account.apple.com.
      </p>
    </form>
  );
}

function TimeZoneRow({
  value,
  macZone,
  onSaved,
}: {
  value: string | null;
  macZone: string | null;
  onSaved: (tz: string) => void;
}) {
  const effective = value ?? macZone ?? null;
  // Browser-only values are read after mount to keep server and client renders identical.
  const [browserZone, setBrowserZone] = useState<string | null>(null);
  const [zones, setZones] = useState<string[]>([]);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(effective ?? "UTC");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const bz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    setBrowserZone(bz);
    setZones(typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [bz]);
    if (!effective) setDraft(bz);
  }, [effective]);

  async function save(tz: string) {
    setError(null);
    try {
      const res = await fetch("/api/account/time-zone", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ time_zone: tz }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "Couldn't save");
      onSaved(tz);
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <div className="tz-row">
      <span className="muted small">
        Time zone for &ldquo;tomorrow at 3pm&rdquo;: <strong>{effective ?? "not set"}</strong>
      </span>
      {!editing ? (
        <>
          {!effective && browserZone && (
            <button type="button" className="btn btn-small" onClick={() => save(browserZone)}>
              Use {browserZone}
            </button>
          )}
          <button type="button" className="btn btn-small" onClick={() => setEditing(true)}>
            Change
          </button>
        </>
      ) : (
        <>
          <select value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="Time zone">
            {zones.map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </select>
          <button type="button" className="btn btn-small btn-primary" onClick={() => save(draft)}>
            Save
          </button>
        </>
      )}
      {error && <span className="error small">{error}</span>}
    </div>
  );
}

function PlanCard({ status, billing }: { status: Status; billing: Billing }) {
  const pro = status.plan === "pro";
  const renews = status.subscription_period_end ? prettyWhen(status.subscription_period_end.slice(0, 10)) : null;
  const waitingForWebhook = billing.justUpgraded && !pro;

  return (
    <section>
      <div className={pro ? "card plan-card plan-pro" : "card plan-card"}>
        <div className="row-between">
          <div>
            <div className="step-title">
              <h2>{pro ? "Pro plan" : "Free plan"}</h2>
              {pro && status.subscription_status === "past_due" && <span className="pill pill-warn">Payment issue</span>}
              {pro && status.subscription_cancel_at_period_end && <span className="pill pill-warn">Cancels at period end</span>}
            </div>
            {pro ? (
              <p className="muted">
                Changes wait for your Mac for as long as it takes.
                {renews && (status.subscription_cancel_at_period_end ? ` Pro ends on ${renews}.` : ` Renews on ${renews}.`)}
              </p>
            ) : (
              <p className="muted">
                Changes wait up to 24 hours for your Mac. <strong>Pro</strong> keeps them waiting until your Mac is back,
                however long it&rsquo;s off, for {billing.priceLabel}.
              </p>
            )}
          </div>
          {pro
            ? billing.portalUrl && (
                <a className="btn btn-small" href={billing.portalUrl} target="_blank" rel="noreferrer">
                  Manage subscription
                </a>
              )
            : billing.upgradeUrl && (
                <a className="btn btn-primary" href={billing.upgradeUrl}>
                  Upgrade to Pro
                </a>
              )}
        </div>
        {waitingForWebhook && (
          <p className="notice" style={{ marginTop: 12 }}>
            Thanks! We&rsquo;re confirming your payment with Stripe. This page switches to Pro automatically in a few
            seconds.
          </p>
        )}
        {billing.justUpgraded && pro && (
          <p className="notice ok-notice" style={{ marginTop: 12 }}>
            You&rsquo;re on Pro. Thanks for upgrading!
          </p>
        )}
      </div>
    </section>
  );
}
