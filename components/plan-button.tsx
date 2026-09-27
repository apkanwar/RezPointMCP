"use client";

import { EmbeddedCheckout, EmbeddedCheckoutProvider } from "@stripe/react-stripe-js";
import { loadStripe, type Stripe } from "@stripe/stripe-js";
import { useCallback, useEffect, useRef, useState } from "react";

export type PlanInfo = {
  plan: "free" | "pro";
  priceLabel: string;
  publishableKey: string | null;
  paymentLinkUrl: string | null;
  portalUrl: string | null;
  renewsOn: string | null;
  cancelsAtPeriodEnd: boolean;
  pastDue: boolean;
};

const BENEFITS = [
  "Waiting Reminders and Notes changes never expire (Free keeps them 24 hours)",
  "Queue as much as you like while your Mac is off, even for weeks",
  "Edit or cancel waiting changes anytime, right from Claude",
  "Cancel anytime from the billing portal",
];

let stripePromise: Promise<Stripe | null> | null = null;

export default function PlanButton({ info }: { info: PlanInfo }) {
  const [open, setOpen] = useState(false);
  const [checkout, setCheckout] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const pro = info.plan === "pro";

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const fetchClientSecret = useCallback(async () => {
    const res = await fetch("/api/stripe/checkout", { method: "POST" });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.client_secret) {
      const message = body.error ?? "Couldn't start checkout";
      setError(message);
      setCheckout(false);
      throw new Error(message);
    }
    return body.client_secret as string;
  }, []);

  function startCheckout() {
    setError(null);
    if (info.publishableKey) {
      stripePromise ??= loadStripe(info.publishableKey);
      setCheckout(true);
    } else if (info.paymentLinkUrl) {
      window.location.assign(info.paymentLinkUrl);
    }
  }

  function close() {
    setOpen(false);
    setCheckout(false);
  }

  return (
    <>
      {pro ? (
        <button type="button" className="btn btn-small btn-pro" onClick={() => setOpen(true)}>
          ★ Pro
        </button>
      ) : (
        <button type="button" className="btn btn-small btn-primary" onClick={() => setOpen(true)}>
          Upgrade to Pro
        </button>
      )}

      <dialog ref={dialog} className={checkout ? "modal modal-wide theme-light" : "modal theme-light"} onClose={close} onCancel={close}>
        <button type="button" className="modal-close" aria-label="Close" onClick={close}>
          ×
        </button>

        {checkout && stripePromise ? (
          <div className="checkout">
            <EmbeddedCheckoutProvider stripe={stripePromise} options={{ fetchClientSecret }}>
              <EmbeddedCheckout />
            </EmbeddedCheckoutProvider>
          </div>
        ) : pro ? (
          <>
            <p className="eyebrow">Your plan</p>
            <h2>You&rsquo;re on Pro</h2>
            <p className="muted">
              {info.pastDue
                ? "There was a problem with your last payment. Update your card to keep Pro."
                : info.renewsOn
                  ? info.cancelsAtPeriodEnd
                    ? `Pro ends on ${info.renewsOn}.`
                    : `Renews on ${info.renewsOn}.`
                  : "Thanks for supporting RezPoint."}
            </p>
            <ul className="checklist">
              {BENEFITS.slice(0, 3).map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
            {info.portalUrl && (
              <a className="btn btn-block" href={info.portalUrl} target="_blank" rel="noreferrer">
                Manage subscription
              </a>
            )}
          </>
        ) : (
          <>
            <p className="eyebrow">RezPoint Pro</p>
            <h2>
              {info.priceLabel.split("/")[0]}
              <span className="per">/{info.priceLabel.split("/")[1] ?? "month"}</span>
            </h2>
            <p className="muted">Everything in Free, plus a queue that waits for your Mac as long as it takes.</p>
            <ul className="checklist">
              {BENEFITS.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <button
              type="button"
              className="btn btn-primary btn-block btn-lg"
              onClick={startCheckout}
              disabled={!info.publishableKey && !info.paymentLinkUrl}
            >
              Continue to checkout
            </button>
            <p className="hint center">Secure payment by Stripe.</p>
          </>
        )}
      </dialog>
    </>
  );
}
