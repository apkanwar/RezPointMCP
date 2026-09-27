"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-fetch";
import { openProModal } from "@/lib/pro-modal";

type Item = {
  id: string;
  summary: string;
  app: "calendar" | "reminders" | "notes" | "contacts";
  via: "icloud" | "mac";
  undoable: boolean;
  undone_at: string | null;
  created_at: string;
};
type Usage = { used: number; change_limit: number; plan: "free" | "pro"; resets_on: string };

const APP_LABEL = { calendar: "Calendar", reminders: "Reminders", notes: "Notes", contacts: "Contacts" } as const;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function when(iso: string) {
  const d = new Date(iso);
  const s = Math.max(0, Math.round((Date.now() - d.getTime()) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

function resets(date: string) {
  const [, m, d] = date.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}`;
}

export default function ActivityPanel({ pro }: { pro: boolean }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch("/api/account/activity");
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Couldn't load activity");
      setItems(body.items);
      setUsage(body.usage);
    } catch (err) {
      setMessage({ ok: false, text: (err as Error).message });
      setItems((prev) => prev ?? []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function undo(item: Item) {
    setBusy(item.id);
    setMessage(null);
    try {
      const res = await apiFetch(`/api/account/activity/${item.id}/undo`, { method: "POST" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "Couldn't undo that change");
      setMessage({ ok: true, text: body.message ?? "Undone." });
      await load();
    } catch (err) {
      setMessage({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(null);
    }
  }

  const nearLimit = usage && usage.plan !== "pro" && usage.used >= usage.change_limit * 0.8;

  return (
    <>
      <div className="panel-head">
        <h1>Activity</h1>
        <span className={pro ? "pill pill-accent" : "pill"}>{pro ? "Last 30 days" : "Last 7 days"}</span>
      </div>
      <p className="lede">Everything Claude changed through RezPoint, newest first.</p>

      {usage &&
        (nearLimit ? (
          <p className="notice" style={{ marginBottom: 16 }}>
            You&rsquo;ve used {usage.used} of {usage.change_limit} free changes this month (resets {resets(usage.resets_on)}).
            Lookups stay free.{" "}
            <button type="button" className="link-button" onClick={openProModal}>
              Pro has no limit
            </button>
            .
          </p>
        ) : (
          <p className="muted small usage-line">
            {usage.plan === "pro"
              ? `${usage.used} changes this month · unlimited on Pro`
              : `${usage.used} of ${usage.change_limit} free changes this month · resets ${resets(usage.resets_on)}`}
          </p>
        ))}

      {message && (
        <p className={message.ok ? "notice ok-notice" : "error"} role={message.ok ? "status" : "alert"} style={{ marginBottom: 16 }}>
          {message.text}
        </p>
      )}

      {items === null ? (
        <p className="muted">Loading…</p>
      ) : items.length === 0 ? (
        <p className="muted">
          No changes yet. When Claude adds an event, reminder, note or contact for you, it shows up here.
        </p>
      ) : (
        <ul className="list activity-list">
          {items.map((it) => (
            <li key={it.id} className={it.undone_at ? "list-row undone" : "list-row"}>
              <div>
                <strong>{it.summary}</strong>
                <div className="muted small">
                  {APP_LABEL[it.app]} · {when(it.created_at)} · {it.via === "mac" ? "via Mac" : "via iCloud"}
                  {it.undone_at ? " · undone" : ""}
                </div>
              </div>
              {it.undoable &&
                !it.undone_at &&
                (pro ? (
                  <button type="button" className="btn btn-small" disabled={busy === it.id} onClick={() => undo(it)}>
                    {busy === it.id ? "Undoing…" : "Undo"}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-small btn-undo-pro"
                    onClick={openProModal}
                    title="Undo is part of RezPoint Pro"
                  >
                    Undo
                    <span className="pro-badge" aria-label="Pro feature">
                      ★ PRO
                    </span>
                  </button>
                ))}
            </li>
          ))}
        </ul>
      )}
      {!pro && items && items.length > 0 && <p className="hint">Pro keeps 30 days of history and can undo calendar changes.</p>}
    </>
  );
}
