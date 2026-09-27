"use client";

import { useState } from "react";

type Result = { connector_url: string; install_command: string };

export default function SetupForm() {
  const [secret, setSecret] = useState("");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/accounts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ admin_secret: secret, label }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Something went wrong");
      setResult(body);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    return (
      <div className="card">
        <p>
          Save these now. They are shown only once, and anyone who has them can access your Apple data.
        </p>
        <label>Connector URL (paste into Claude)</label>
        <pre>{result.connector_url}</pre>
        <label>Mac agent install command (run in Terminal)</label>
        <pre>{result.install_command}</pre>
      </div>
    );
  }

  return (
    <form className="card" onSubmit={submit}>
      <label htmlFor="secret">Admin secret</label>
      <input id="secret" type="password" value={secret} onChange={(e) => setSecret(e.target.value)} required />
      <label htmlFor="label">Name (optional)</label>
      <input id="label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Personal Mac" />
      <button type="submit" disabled={busy}>
        {busy ? "Creating…" : "Create connector"}
      </button>
      {error && <p className="error">{error}</p>}
    </form>
  );
}
