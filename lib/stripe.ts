import { createHmac, timingSafeEqual } from "node:crypto";

// Stripe webhook signature verification (no SDK or API key needed):
// https://docs.stripe.com/webhooks#verify-manually

const TOLERANCE_SECONDS = 300;

export function verifyStripeSignature(payload: string, header: string | null, secret: string, now = Date.now()) {
  if (!header) return false;
  const parts = header.split(",").map((p) => p.split("=") as [string, string]);
  const timestamp = Number(parts.find(([k]) => k === "t")?.[1]);
  const signatures = parts.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!Number.isFinite(timestamp) || !signatures.length) return false;
  if (Math.abs(now / 1000 - timestamp) > TOLERANCE_SECONDS) return false;

  const expected = createHmac("sha256", secret).update(`${timestamp}.${payload}`).digest();
  return signatures.some((sig) => {
    const given = Buffer.from(sig, "hex");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

type StripeObject = Record<string, unknown> & { id: string };
export type StripeEvent = { id: string; type: string; created: number; data: { object: StripeObject } };

export type BillingUpdate = {
  accountId: string | null;
  customer: string | null;
  subscription: string | null;
  status: string;
  periodEnd: string | null;
  cancelAtPeriodEnd: boolean | null;
};

const str = (v: unknown) => (typeof v === "string" && v ? v : null);
const idOf = (v: unknown) => str(v) ?? (v && typeof v === "object" ? str((v as { id?: unknown }).id) : null);
const iso = (secs: unknown) => (typeof secs === "number" ? new Date(secs * 1000).toISOString() : null);

/** Map a Stripe event to a plan update, or null for events we don't act on. */
export function billingUpdateFrom(event: StripeEvent): BillingUpdate | null {
  const o = event.data.object;
  switch (event.type) {
    case "checkout.session.completed": {
      if (o.mode !== "subscription") return null;
      const paid = o.payment_status === "paid" || o.payment_status === "no_payment_required";
      return {
        accountId: str(o.client_reference_id),
        customer: idOf(o.customer),
        subscription: idOf(o.subscription),
        status: paid ? "active" : "incomplete",
        periodEnd: null,
        cancelAtPeriodEnd: null,
      };
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const metadata = (o.metadata ?? {}) as Record<string, unknown>;
      // current_period_end lives on subscription items in newer API versions.
      const items = (o.items as { data?: { current_period_end?: number }[] } | undefined)?.data ?? [];
      return {
        accountId: str(metadata.account_id),
        customer: idOf(o.customer),
        subscription: o.id,
        status: event.type === "customer.subscription.deleted" ? "canceled" : (str(o.status) ?? "incomplete"),
        periodEnd: iso(o.current_period_end ?? items[0]?.current_period_end),
        cancelAtPeriodEnd: typeof o.cancel_at_period_end === "boolean" ? o.cancel_at_period_end : Boolean(o.cancel_at),
      };
    }
    default:
      return null;
  }
}

/** Payment Link URL for a specific account, with the email prefilled. */
export function upgradeUrl(accountId: string, email: string) {
  const base = process.env.STRIPE_PAYMENT_LINK_URL;
  if (!base) return null;
  const url = new URL(base);
  url.searchParams.set("client_reference_id", accountId);
  url.searchParams.set("prefilled_email", email);
  return url.toString();
}

export function portalUrl(email: string) {
  const base = process.env.STRIPE_PORTAL_URL;
  if (!base) return null;
  const url = new URL(base);
  url.searchParams.set("prefilled_email", email);
  return url.toString();
}

export const PRO_PRICE_LABEL = process.env.PRO_PRICE_LABEL ?? "US$4.99/month";
