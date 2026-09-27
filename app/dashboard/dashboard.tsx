"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import CopyField from "@/components/copy-field";
import type { Overview } from "@/lib/session";

type Status = Overview & { agent_online: boolean };

function ago(iso: string | null) {
  if (!iso) return "never";
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString();
}

async function call(url: string, method: string) {
  const res = await fetch(url, { method });
  const body = await res.json().catch(() => ({}));
  if (res.status === 401) window.location.assign("/login?next=/dashboard");
  if (!res.ok) throw new Error(body.error ?? "Something went wrong");
  return body;
}

export default function Dashboard({ initial, connectorUrl }: { initial: Status; connectorUrl: string }) {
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

        <li className={macDone ? "step done" : "step"}>
          <div className="step-num">{macDone ? "✓" : "2"}</div>
          <div className="step-body">
            <div className="step-title">
              <h2>Install the helper on your Mac</h2>
              {macDone ? (
                <span className="pill pill-ok">Mac connected</span>
              ) : status.agent_configured && status.agent_last_seen ? (
                <span className="pill pill-warn">Offline · last seen {ago(status.agent_last_seen)}</span>
              ) : (
                <span className="pill">Not connected yet</span>
              )}
            </div>
            {macDone && info && (
              <p className="muted">
                {info.computer ?? "Your Mac"}
                {info.macos ? ` · macOS ${info.macos}` : ""}
                {info.timeZone ? ` · ${info.timeZone}` : ""} · checked in {ago(status.agent_last_seen)}
              </p>
            )}
            {!installCommand ? (
              <>
                {!macDone && <p>Do this on the Mac that has your Calendar, Reminders and Notes.</p>}
                <button
                  type="button"
                  className={macDone ? "btn btn-small" : "btn btn-primary"}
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
              </>
            ) : (
              <>
                <ol className="substeps">
                  <li>
                    Copy this command. It contains a private key, so don&rsquo;t share it.
                    <CopyField value={installCommand} multiline />
                  </li>
                  <li>
                    Open <strong>Terminal</strong> (<kbd>⌘</kbd> + <kbd>Space</kbd>, type <em>Terminal</em>, press{" "}
                    <kbd>Return</kbd>), paste the command and press <kbd>Return</kbd>.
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
                Name it <strong>Apple</strong> and paste this URL:
                <CopyField value={connectorUrl} />
              </li>
              <li>
                Click <strong>Add</strong>, then <strong>Connect</strong>, and approve with this account.
              </li>
            </ol>
          </div>
        </li>

        <li className={macDone && claudeDone ? "step done" : "step"}>
          <div className="step-num">4</div>
          <div className="step-body">
            <h2>Try it</h2>
            <p>In a new Claude chat with the Apple connector switched on, ask:</p>
            <ul className="examples">
              <li>&ldquo;What&rsquo;s on my calendar this week?&rdquo;</li>
              <li>&ldquo;Remind me to call the bank tomorrow at 10am.&rdquo;</li>
              <li>&ldquo;Add a note called Groceries with milk, eggs and coffee.&rdquo;</li>
            </ul>
            <p className="hint">
              Stuck? See the <Link href="/setup#troubleshooting">troubleshooting tips</Link>.
            </p>
          </div>
        </li>
      </ol>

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
