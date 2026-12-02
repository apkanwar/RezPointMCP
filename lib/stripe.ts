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
export const PRO_ANNUAL_PRICE_LABEL = process.env.PRO_ANNUAL_PRICE_LABEL ?? "US$49/year";

/**
 * In-page (embedded) Checkout needs a secret key that can create Checkout
 * Sessions, the matching publishable key and the Pro price. Without them the
 * upgrade modal falls back to the Payment Link.
 */
export function embeddedCheckoutConfig() {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  const publishableKey = process.env.STRIPE_PUBLISHABLE_KEY;
  const priceId = process.env.STRIPE_PRO_PRICE_ID;
  if (!secretKey || !publishableKey || !priceId) return null;
  return { secretKey, publishableKey, priceId, annualPriceId: process.env.STRIPE_PRO_ANNUAL_PRICE_ID || null };
}

/** The yearly plan is only sold through in-page checkout (the Payment Link is monthly). */
export function annualPlanAvailable() {
  return !!embeddedCheckoutConfig()?.annualPriceId;
}

export type BillingInterval = "month" | "year";

type CheckoutInput = {
  accountId: string;
  email: string;
  customer: string | null;
  returnUrl: string;
  interval: BillingInterval;
};

/** Create an embedded Checkout Session for Pro and return its client secret. */
export async function createProCheckout(input: CheckoutInput) {
  const config = embeddedCheckoutConfig();
  if (!config) throw new Error("Embedded checkout isn't configured");
  const price = input.interval === "year" ? config.annualPriceId : config.priceId;
  if (!price) throw new Error("The yearly plan isn't available");

  const create = async (uiMode: string) => {
    const form = new URLSearchParams({
      mode: "subscription",
      ui_mode: uiMode,
      "line_items[0][price]": price,
      "line_items[0][quantity]": "1",
      client_reference_id: input.accountId,
      "subscription_data[metadata][account_id]": input.accountId,
      "metadata[account_id]": input.accountId,
      return_url: input.returnUrl,
      // Shown beside the pay button: the renewal terms the customer is agreeing to.
      "custom_text[submit][message]": `RezPoint Pro renews automatically every ${input.interval} until you cancel. Cancel anytime from the billing portal; Pro stays active until the end of the paid period.`,
    });
    if (input.customer) form.set("customer", input.customer);
    else form.set("customer_email", input.email);

    const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: { authorization: `Bearer ${config.secretKey}`, "content-type": "application/x-www-form-urlencoded" },
      body: form,
    });
    const body = (await res.json().catch(() => ({}))) as { client_secret?: string; error?: { message?: string; param?: string } };
    return { ok: res.ok, body };
  };

  // Newer API versions call it `embedded_page`; older ones `embedded`.
  let result = await create("embedded_page");
  if (!result.ok && result.body.error?.param === "ui_mode") result = await create("embedded");
  if (!result.ok || !result.body.client_secret) {
    throw new Error(result.body.error?.message ?? "Stripe couldn't start checkout");
  }
  return result.body.client_secret;
}

/** What the header's plan button needs for this account. */
export function planInfo(o: {
  account_id: string;
  email: string;
  plan: "free" | "pro";
  subscription_status: string | null;
  subscription_period_end: string | null;
  subscription_cancel_at_period_end: boolean;
}) {
  const end = o.subscription_period_end ? new Date(o.subscription_period_end) : null;
  return {
    plan: o.plan,
    priceLabel: PRO_PRICE_LABEL,
    annualPriceLabel: annualPlanAvailable() ? PRO_ANNUAL_PRICE_LABEL : null,
    publishableKey: embeddedCheckoutConfig()?.publishableKey ?? null,
    paymentLinkUrl: upgradeUrl(o.account_id, o.email),
    portalUrl: portalUrl(o.email),
    renewsOn: end ? end.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }) : null,
    cancelsAtPeriodEnd: o.subscription_cancel_at_period_end,
    pastDue: o.subscription_status === "past_due",
  };
}
