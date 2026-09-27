import { json, isSameOrigin, originOf } from "@/lib/http";
import { currentOverview } from "@/lib/session";
import { type BillingInterval, createProCheckout, embeddedCheckoutConfig } from "@/lib/stripe";

// Starts an in-page Stripe Checkout for Pro and returns its client secret.
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return json({ error: "Cross-site request blocked" }, { status: 403 });
  if (!embeddedCheckoutConfig()) return json({ error: "Checkout isn't available" }, { status: 503 });
  const overview = await currentOverview();
  if (!overview) return json({ error: "Not signed in" }, { status: 401 });
  if (overview.plan === "pro") return json({ error: "You're already on Pro" }, { status: 409 });
  const body = (await req.json().catch(() => ({}))) as { interval?: unknown };
  const interval: BillingInterval = body.interval === "year" ? "year" : "month";

  try {
    const clientSecret = await createProCheckout({
      accountId: overview.account_id,
      email: overview.email,
      customer: null,
      returnUrl: `${originOf(req)}/dashboard?upgraded=1`,
      interval,
    });
    return json({ client_secret: clientSecret });
  } catch (err) {
    console.error("stripe checkout", err);
    return json({ error: "Couldn't start checkout. Please try again." }, { status: 502 });
  }
}
