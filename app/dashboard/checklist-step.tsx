import type { Overview } from "@/lib/session";

/** Optional setup step: adding the shortcut that lets the Mac helper make real checklists in Notes. */
export default function ChecklistStep({
  info,
  macInstalled,
  macOnline,
}: {
  info: Overview["agent_info"];
  macInstalled: boolean;
  macOnline: boolean;
}) {
  const state = macInstalled ? info?.checklists : undefined;
  const ready = state === "ready";
  const download = (
    <a className="btn btn-small" href="/agent/RezPoint%20Checklist.shortcut" download>
      Download shortcut
    </a>
  );

  return (
    <li className={ready ? "step done" : "step"}>
      <div className="step-num" aria-hidden>{ready ? "✓" : "3"}</div>
      <div className="step-body">
        <div className="step-title">
          <h2>Add checklists to Notes</h2>
          {ready ? <span className="pill pill-ok">Ready</span> : <span className="pill">Optional</span>}
        </div>
        {ready ? (
          <p>
            Claude can make checklists you can tick off, and add to them later. Keep <strong>RezPoint Checklist</strong>{" "}
            in your Shortcuts app, because the Mac helper uses it.
          </p>
        ) : (
          <p>
            Lets Claude make checklists you can tick off, and add to them later. Without this, Claude uses bulleted
            lists.
          </p>
        )}

        {!macInstalled && <p className="hint">Install the Mac helper in step 1 first.</p>}
        {macInstalled && !state && (
          <p className="hint">
            Your Mac helper needs an update first. In step 1, click <strong>Reinstall or move to another Mac</strong> and
            run the new command on your Mac.
          </p>
        )}
        {state === "unsupported" && <p className="hint">Notes on your Mac can&rsquo;t do this until you update macOS.</p>}

        {state === "asking" && (
          <p role="status">
            <strong>Your Mac is asking now.</strong> Click <strong>Always Allow</strong> on both questions about
            &ldquo;RezPoint Checklist&rdquo;.
          </p>
        )}
        {state === "blocked" && (
          <>
            <p>
              <strong>That didn&rsquo;t work yet.</strong> Delete RezPoint Checklist in the Shortcuts app, then add it
              again:
            </p>
            {info?.checklists_error && <p className="muted small">Your Mac said: {info.checklists_error}</p>}
          </>
        )}
        {(state === "missing" || state === "blocked") && (
          <>
            <ol className="substeps">
              <li>
                On your Mac, download the shortcut:
                <div style={{ marginTop: 8 }}>{download}</div>
              </li>
              <li>
                Open the downloaded file and click <strong>Add Shortcut</strong>.
              </li>
              <li>
                Your Mac then asks two questions about &ldquo;RezPoint Checklist&rdquo;. Click{" "}
                <strong>Always Allow</strong> both times.
              </li>
            </ol>
            <p className="hint" role="status">
              {macOnline
                ? "Waiting for the shortcut… this page updates automatically."
                : "Your Mac is offline. This continues when it’s back."}
            </p>
          </>
        )}
        {/* Still here once it's added, for anyone who needs the file again. */}
        {(state === "asking" || ready) && <p>{download}</p>}
      </div>
    </li>
  );
}
