"use client";

import { UserButton, useClerk, useUser } from "@clerk/nextjs";
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-fetch";
import { openProModal } from "@/lib/pro-modal";
import { DASHBOARD_TABS, DEFAULT_TAB_KEY, type DashboardTab, TAB_TITLES } from "@/lib/dashboard-tabs";
import type { PlanInfo } from "./plan-button";

// The account icon's menu, with RezPoint's own Settings and Plan & billing
// pages inside Clerk's "Manage account" window.

const GearIcon = () => (
  <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
    <circle cx="10" cy="10" r="2.6" />
    <path d="M10 1.8v2.1M10 16.1v2.1M18.2 10h-2.1M3.9 10H1.8M15.8 4.2l-1.5 1.5M5.7 14.3l-1.5 1.5M15.8 15.8l-1.5-1.5M5.7 5.7 4.2 4.2" strokeLinecap="round" />
  </svg>
);

const StarIcon = () => (
  <svg viewBox="0 0 20 20" width="16" height="16" fill="currentColor" aria-hidden>
    <path d="M10 1.8l2.4 5 5.4.6-4 3.7 1.1 5.4L10 13.8l-4.9 2.7 1.1-5.4-4-3.7 5.4-.6z" />
  </svg>
);

function DeleteAccount({ plan }: { plan: PlanInfo | null }) {
  const clerk = useClerk();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // Active, trialing or past-due Pro must be cancelled first so billing doesn't continue.
  const activePro = plan?.plan === "pro" && !plan.cancelsAtPeriodEnd;

  async function remove() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await apiFetch("/api/account/delete", { method: "POST" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "Couldn't delete your account. Please try again.");
      try {
        await clerk.signOut({ redirectUrl: "/?account=deleted" });
      } catch {
        window.location.assign("/?account=deleted");
      }
    } catch (err) {
      setMessage((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="clerk-danger">
      <h2>Delete account</h2>
      <div className="clerk-row">
        <div>
          <h3>Delete your RezPoint MCP account</h3>
          <p>Removes your account and its data right away. This can&rsquo;t be undone.</p>
        </div>
        {!open && (
          <button type="button" className="clerk-button danger" onClick={() => setOpen(true)} aria-expanded={open}>
            Delete account
          </button>
        )}
      </div>
      {open && (
        <div className="clerk-confirm">
          {activePro ? (
            <>
              <p>
                <strong>Cancel Pro first.</strong> Your subscription is still active, so deleting now would leave it
                billing. Cancel it in the billing portal, then come back here.
              </p>
              <div className="actions">
                {plan?.portalUrl && (
                  <a className="clerk-button" href={plan.portalUrl} target="_blank" rel="noreferrer">
                    Open billing portal
                  </a>
                )}
                <button type="button" className="clerk-button" onClick={() => setOpen(false)}>
                  Back
                </button>
              </div>
            </>
          ) : (
            <>
              <p>This deletes, straight away:</p>
              <ul>
                <li>your account, settings and sign-in</li>
                <li>your iCloud connection and encrypted app-specific password</li>
                <li>your activity, undo history, queue and usage</li>
                <li>every connected app and private connector URL</li>
              </ul>
              <p>
                Stripe keeps its own billing records, as tax law requires. Remove the connector in Claude and uninstall
                the Mac helper as well.
              </p>
              <label htmlFor="delete-confirm">Type DELETE to confirm</label>
              <input
                id="delete-confirm"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                autoComplete="off"
                spellCheck={false}
              />
              <div className="actions">
                <button
                  type="button"
                  className="clerk-button danger"
                  disabled={typed.trim() !== "DELETE" || busy}
                  onClick={remove}
                >
                  {busy ? "Deleting…" : "Delete my account"}
                </button>
                <button type="button" className="clerk-button" onClick={() => setOpen(false)} disabled={busy}>
                  Cancel
                </button>
              </div>
            </>
          )}
          {message && (
            <p className="clerk-status" role="alert">
              {message}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function SettingsPage({ plan }: { plan: PlanInfo | null }) {
  const { user } = useUser();
  const current = (user?.unsafeMetadata?.[DEFAULT_TAB_KEY] as DashboardTab | undefined) ?? "setup";
  const [value, setValue] = useState<DashboardTab>(current);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");

  useEffect(() => setValue(current), [current]);

  async function save(next: DashboardTab) {
    setValue(next);
    if (!user) return;
    setState("saving");
    try {
      await user.update({ unsafeMetadata: { ...user.unsafeMetadata, [DEFAULT_TAB_KEY]: next } });
      setState("saved");
    } catch {
      setState("error");
    }
  }

  return (
    <div className="clerk-page theme-light">
      <h2>Settings</h2>
      <div className="clerk-row">
        <div>
          <h3>Default page</h3>
          <p>The dashboard tab that opens when you sign in or go to your dashboard.</p>
        </div>
        <select value={value} onChange={(e) => save(e.target.value as DashboardTab)} aria-label="Default page">
          {DASHBOARD_TABS.map((t) => (
            <option key={t} value={t}>
              {TAB_TITLES[t]}
            </option>
          ))}
        </select>
      </div>
      <p className="clerk-status" role="status">
        {state === "saving" ? "Saving…" : state === "saved" ? "Saved." : state === "error" ? "Couldn't save. Please try again." : ""}
      </p>
      <DeleteAccount plan={plan} />
    </div>
  );
}

type Usage = { used: number; change_limit: number; plan: "free" | "pro"; resets_on: string };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const shortDate = (d: string) => `${MONTHS[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}`;

export function PlanPage({ info }: { info: PlanInfo }) {
  const clerk = useClerk();
  const [usage, setUsage] = useState<Usage | null>(null);
  const pro = info.plan === "pro";

  useEffect(() => {
    apiFetch("/api/account/usage")
      .then((r) => (r.ok ? r.json() : null))
      .then((b) => b?.usage && setUsage(b.usage))
      .catch(() => {});
  }, []);

  function upgrade() {
    clerk.closeUserProfile();
    // Let Clerk's window close before the Pro modal opens.
    setTimeout(openProModal, 150);
  }

  return (
    <div className="clerk-page theme-light">
      <h2>Plan &amp; billing</h2>
      <div className="clerk-row">
        <div>
          <h3>{pro ? "RezPoint Pro" : "Free plan"}</h3>
          <p>
            {pro
              ? info.pastDue
                ? "There was a problem with your last payment. Update your card to keep Pro."
                : info.renewsOn
                  ? info.cancelsAtPeriodEnd
                    ? `Pro ends on ${info.renewsOn}.`
                    : `Renews on ${info.renewsOn}.`
                  : "Unlimited changes, a queue that never expires, and undo."
              : "200 changes a month, 7 days of activity."}
          </p>
        </div>
        {pro ? (
          info.portalUrl && (
            <a className="clerk-button" href={info.portalUrl} target="_blank" rel="noreferrer">
              Manage subscription
            </a>
          )
        ) : (
          <button type="button" className="clerk-button primary" onClick={upgrade}>
            Upgrade to Pro
          </button>
        )}
      </div>
      <div className="clerk-row">
        <div>
          <h3>This month</h3>
          <p>
            {!usage
              ? "Loading…"
              : usage.plan === "pro"
                ? `${usage.used} changes so far. No limit on Pro.`
                : `${usage.used} of ${usage.change_limit} free changes used. Resets ${shortDate(usage.resets_on)}. Lookups don't count.`}
          </p>
        </div>
      </div>
      {!pro && (
        <p className="clerk-note">
          Pro is {info.priceLabel}
          {info.annualPriceLabel ? ` or ${info.annualPriceLabel}` : ""} (US dollars) and renews automatically until you
          cancel. Cancel anytime.
        </p>
      )}
    </div>
  );
}

export default function AccountMenu({ plan }: { plan: PlanInfo | null }) {
  return (
    <UserButton>
      <UserButton.MenuItems>
        <UserButton.Action label="Settings" labelIcon={<GearIcon />} open="settings" />
        {plan && <UserButton.Action label="Plan & billing" labelIcon={<StarIcon />} open="plan" />}
        <UserButton.Action label="manageAccount" />
        <UserButton.Action label="signOut" />
      </UserButton.MenuItems>
      <UserButton.UserProfilePage label="Settings" url="settings" labelIcon={<GearIcon />}>
        <SettingsPage plan={plan} />
      </UserButton.UserProfilePage>
      {plan && (
        <UserButton.UserProfilePage label="Plan & billing" url="plan" labelIcon={<StarIcon />}>
          <PlanPage info={plan} />
        </UserButton.UserProfilePage>
      )}
    </UserButton>
  );
}
