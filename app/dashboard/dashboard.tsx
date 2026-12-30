"use client";

import { NOT_APP_PASSWORD, normalizeAppPassword } from "@/lib/app-password";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import CopyField from "@/components/copy-field";
import { apiFetch, clerkSignedOut } from "@/lib/api-fetch";
import { type DashboardTab, TAB_TITLES } from "@/lib/dashboard-tabs";
import { openProModal } from "@/lib/pro-modal";
import ActivityPanel from "./activity";
import ChecklistStep from "./checklist-step";
import Faq from "./faq";
import type { Overview, QueueItem } from "@/lib/session";

type Status = Overview & {
  agent_online: boolean;
  queue: QueueItem[];
  recent_expired?: { expired: number; latest: string | null };
};

const EXPIRED_DISMISS_KEY = "rezpoint:expired-dismissed";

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
  const res = await apiFetch(url, { method });
  const body = await res.json().catch(() => ({}));
  // Only leave the page when Clerk agrees the session is gone.
  if (res.status === 401 && clerkSignedOut()) window.location.assign("/sign-in?redirect_url=%2Fdashboard");
  if (!res.ok) throw new Error(body.error ?? "Something went wrong");
  return body;
}

export type Tab = DashboardTab;
const TAB_LABELS = TAB_TITLES;

type AppleIdHint = { email: string | null; viaApple: boolean };

export default function Dashboard({
  initial,
  initialTab,
  connectorUrl,
  appleId,
  justUpgraded,
}: {
  initial: Status;
  initialTab: Tab;
  connectorUrl: string;
  appleId: AppleIdHint;
  justUpgraded: boolean;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [status, setStatus] = useState<Status>(initial);
  const [installCommand, setInstallCommand] = useState<string | null>(null);
  const [personalUrl, setPersonalUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Remembered per browser: which expiry notice the user already closed.
  const [dismissedExpiry, setDismissedExpiry] = useState<string | null>(null);
  useEffect(() => {
    try {
      setDismissedExpiry(localStorage.getItem(EXPIRED_DISMISS_KEY));
    } catch {
      // storage unavailable; the notice just shows again
    }
  }, []);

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

  // When a payment lands, refresh server components so the header shows Pro.
  const plan = status.plan;
  const firstPlan = useRef(plan);
  useEffect(() => {
    if (plan !== firstPlan.current) {
      firstPlan.current = plan;
      router.refresh();
    }
  }, [plan, router]);

  function selectTab(next: Tab) {
    setTab(next);
    const url = new URL(window.location.href);
    url.searchParams.delete("upgraded");
    if (next === "setup") url.searchParams.delete("tab");
    else url.searchParams.set("tab", next);
    window.history.replaceState(null, "", url);
  }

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
  const pro = status.plan === "pro";

  const counts: Partial<Record<Tab, number>> = { queue: status.queue.length, apps: status.connections.length };
  const tabs = Object.keys(TAB_LABELS) as Tab[];

  // Arrow keys move between tabs (WAI-ARIA tabs pattern, automatic activation).
  function onTabKey(e: React.KeyboardEvent<HTMLButtonElement>) {
    const i = tabs.indexOf(tab);
    const next =
      e.key === "ArrowDown" || e.key === "ArrowRight"
        ? tabs[(i + 1) % tabs.length]
        : e.key === "ArrowUp" || e.key === "ArrowLeft"
          ? tabs[(i - 1 + tabs.length) % tabs.length]
          : e.key === "Home"
            ? tabs[0]
            : e.key === "End"
              ? tabs[tabs.length - 1]
              : null;
    if (!next) return;
    e.preventDefault();
    selectTab(next);
    document.getElementById(`tab-${next}`)?.focus();
  }

  // Read out connection changes picked up by polling, without moving focus.
  const statusSummary = [
    icloudDone ? "iCloud Calendar connected." : null,
    macDone ? "Mac helper connected." : macInstalled ? "Mac helper offline." : null,
    claudeDone ? "Claude connected." : null,
    macInstalled && info?.checklists === "ready" ? "Checklists in Notes ready." : null,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="dash">
      <nav className="dash-side" aria-label="Dashboard">
      <div className="dash-nav" role="tablist" aria-label="Dashboard sections" aria-orientation="vertical">
        {tabs.map((t) => (
          <button
            key={t}
            id={`tab-${t}`}
            type="button"
            role="tab"
            aria-selected={tab === t}
            aria-controls="dash-panel"
            tabIndex={tab === t ? 0 : -1}
            onClick={() => selectTab(t)}
            onKeyDown={onTabKey}
          >
            {TAB_LABELS[t]}
            {!!counts[t] && (
              <span className="count">
                {counts[t]}
                <span className="sr-only"> {t === "queue" ? "waiting" : "connected"}</span>
              </span>
            )}
          </button>
        ))}
      </div>
      </nav>

      <main id="content" className="dash-main">
        <p className="sr-only" aria-live="polite">
          {statusSummary}
        </p>
        <div id="dash-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {justUpgraded && (
          <p className={pro ? "notice ok-notice" : "notice"} role="status" style={{ marginBottom: 20 }}>
            {pro
              ? "You’re on Pro. Thanks for upgrading!"
              : "Thanks! We’re confirming your payment with Stripe. Pro switches on automatically in a few seconds."}
          </p>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        {tab === "setup" && (
          <>
            <h1>Setup RezPoint&rsquo;s Custom MCP</h1>

            <ol className="steps">
              <li className={appleDone ? "step done" : "step"}>
                <div className="step-num" aria-hidden>{appleDone ? "✓" : "1"}</div>
                <div className="step-body">
                  <div className="step-title">
                    <h2>Connect your Apple account</h2>
                    {appleDone && <span className="pill pill-ok">Connected</span>}
                  </div>
                  <div className="option">
                    <div className="option-head">
                      <h3>iCloud Calendar</h3>
                      <span className="pill pill-accent">No Mac needed</span>
                      {icloudDone && <span className="pill pill-ok">Connected</span>}
                    </div>
                    {icloudDone ? (
                      <div className="row-between">
                        <p className="muted">
                          Connected as <strong>{status.icloud_apple_id}</strong>.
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
                        hint={appleId}
                        onConnected={(id, timeZone) =>
                          setStatus((s) => ({
                            ...s,
                            icloud_apple_id: id,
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
                      <span className="pill">Reminders &amp; Notes</span>
                      {macDone ? (
                        <span className="pill pill-ok">Mac connected</span>
                      ) : macInstalled ? (
                        <span className="pill pill-warn">Offline · last seen {ago(status.agent_last_seen)}</span>
                      ) : null}
                    </div>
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
                            Click <strong>OK</strong> when your Mac asks if &ldquo;RezPoint Helper&rdquo; may control
                            Calendar, Reminders and Notes, and <strong>Allow Full Access</strong> to Reminders.
                          </li>
                        </ol>
                        <p className="hint" role="status">
                          {macDone ? "Your Mac is connected." : "Waiting for your Mac… this page updates automatically."}
                        </p>
                      </>
                    )}
                    {macInstalled && (
                      <details className="inline-details">
                        <summary>Remove the Mac helper</summary>
                        <ol className="substeps">
                          <li>
                            On your Mac, paste this into <strong>Terminal</strong> and press <kbd>Return</kbd>. It stops
                            the helper, deletes it and its settings, and clears its macOS permissions.
                            <CopyField value={`curl -fsSL ${new URL(connectorUrl).origin}/agent/uninstall.sh | bash`} />
                          </li>
                          {info?.checklists && (
                            <li>
                              If you added checklists, delete <strong>RezPoint Checklist</strong> in the Shortcuts app.
                            </li>
                          )}
                          <li>
                            To stop using RezPoint completely, also remove the connector in Claude&rsquo;s{" "}
                            <strong>Settings → Connectors</strong>.
                          </li>
                        </ol>
                      </details>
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
                <div className="step-num" aria-hidden>{claudeDone ? "✓" : "2"}</div>
                <div className="step-body">
                  <div className="step-title">
                    <h2>Add the connector in Claude</h2>
                    {claudeDone ? (
                      <span className="pill pill-ok">Claude connected</span>
                    ) : (
                      <span className="pill">Not connected yet</span>
                    )}
                  </div>
                  <ol className="substeps">
                    <li>
                      In Claude (claude.ai or the desktop app), open <strong>Settings → Connectors</strong> and click{" "}
                      <strong>Add custom connector</strong>.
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

              <ChecklistStep info={info} macInstalled={macInstalled} macOnline={macDone} />

              <li className={appleDone && claudeDone ? "step done" : "step"}>
                <div className="step-num" aria-hidden>4</div>
                <div className="step-body">
                  <h2>Try it</h2>
                  <p>Ask Claude:</p>
                  <ul className="examples">
                    <li>&ldquo;What&rsquo;s on my calendar this week?&rdquo;</li>
                    <li>&ldquo;Move my dentist appointment to Thursday at 4pm.&rdquo;</li>
                    {macInstalled && <li>&ldquo;Remind me to call the bank tomorrow at 10am.&rdquo;</li>}
                    {macInstalled && <li>&ldquo;Add a note called Groceries with milk, eggs and coffee.&rdquo;</li>}
                    {macInstalled && info?.checklists === "ready" && (
                      <li>&ldquo;Make a packing checklist in Notes for my trip.&rdquo;</li>
                    )}
                  </ul>
                </div>
              </li>
            </ol>
          </>
        )}

        {tab === "queue" && (
          <>
            <div className="panel-head">
              <h1>Waiting for your Mac</h1>
              {!pro && <span className="pill">Free · waits up to 24 hours</span>}
            </div>
            {!pro &&
              !!status.recent_expired?.expired &&
              status.recent_expired.latest !== dismissedExpiry && (
                <div className="notice dismissible" role="status">
                  <span>
                    {status.recent_expired.expired === 1
                      ? "1 change expired in the last day because your Mac stayed offline."
                      : `${status.recent_expired.expired} changes expired in the last day because your Mac stayed offline.`}{" "}
                    <button type="button" className="link-button" onClick={openProModal}>
                      Pro keeps them waiting
                    </button>
                    .
                  </span>
                  <button
                    type="button"
                    className="notice-close"
                    aria-label="Dismiss this notice"
                    onClick={() => {
                      const latest = status.recent_expired?.latest ?? "";
                      setDismissedExpiry(latest);
                      try {
                        localStorage.setItem(EXPIRED_DISMISS_KEY, latest);
                      } catch {
                        // ignore
                      }
                    }}
                  >
                    ×
                  </button>
                </div>
              )}
            {status.queue.length === 0 ? (
              <p className="muted">Nothing waiting.</p>
            ) : (
              <>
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
          </>
        )}

        {tab === "activity" && <ActivityPanel pro={pro} />}

        {tab === "apps" && (
          <>
            <h1>Connected Apps</h1>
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

            <details className="advanced">
              <summary>Advanced: use with other MCP apps</summary>
              <p className="muted">A private connector URL for apps without sign-in. Keep it secret.</p>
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
        )}

        {tab === "faq" && <Faq connectorUrl={connectorUrl} />}
        </div>
      </main>
    </div>
  );
}

function ICloudForm({
  hint,
  onConnected,
}: {
  hint: AppleIdHint;
  onConnected: (appleId: string, timeZone: string) => void;
}) {
  const [appleId, setAppleId] = useState(hint.email ?? "");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string[] | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    // Checked here first so a main Apple Account password never leaves the browser.
    const appPassword = normalizeAppPassword(password);
    if (!appPassword) {
      setPassword("");
      setError(NOT_APP_PASSWORD);
      return;
    }
    setBusy(true);
    setError(null);
    const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    try {
      const res = await apiFetch("/api/account/icloud", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ apple_id: appleId, password: appPassword, time_zone: browserZone }),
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
      {hint.viaApple && (
        <p className="notice ok-notice">
          {hint.email ? "Your Apple ID is filled in. Just add an app-specific password." : "Just add your Apple ID and an app-specific password."}
        </p>
      )}
      <p>
        Create an <strong>app-specific password</strong>. It&rsquo;s a separate key that Apple makes for one app, and you
        can revoke it anytime. <strong>Never enter your Apple Account password here.</strong>
      </p>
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
          Click <strong>+</strong>, name it <em>RezPoint</em>, and copy the password it shows (like{" "}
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
            aria-describedby="asp-note"
            required
          />
        </div>
      </div>
      <p id="asp-note" className="hint">
        RezPoint receives this key and stores it encrypted. We use it only for your iCloud Calendar and Contacts. See the{" "}
        <a href="/privacy">privacy policy</a>.
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="btn btn-primary" disabled={busy} style={{ marginTop: 14 }}>
        {busy ? "Checking with iCloud…" : "Connect iCloud Calendar"}
      </button>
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
      const res = await apiFetch("/api/account/time-zone", {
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
        Time zone: <strong>{effective ?? "not set"}</strong>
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
      {error && (
        <span className="error small" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
