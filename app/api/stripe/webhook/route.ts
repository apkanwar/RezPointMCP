import { srpc } from "@/lib/db";
import { json } from "@/lib/http";
import { type StripeEvent, billingUpdateFrom, verifyStripeSignature } from "@/lib/stripe";

// Stripe → plan changes. Returns 2xx for handled/ignored events and 5xx on
// failures so Stripe retries.
export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return json({ error: "Webhook not configured" }, { status: 500 });

  const payload = await req.text();
  if (!verifyStripeSignature(payload, req.headers.get("stripe-signature"), secret)) {
    return json({ error: "Invalid signature" }, { status: 400 });
  }

  const event = JSON.parse(payload) as StripeEvent;
  const update = billingUpdateFrom(event);
  if (!update) return json({ received: true, outcome: "ignored" });

  const outcome = await srpc<string>("stripe_apply_event", {
    p_event_id: event.id,
    p_event_type: event.type,
    p_event_created: new Date(event.created * 1000).toISOString(),
    p_account_id: update.accountId,
    p_customer: update.customer,
    p_subscription: update.subscription,
    p_status: update.status,
    p_period_end: update.periodEnd,
    p_cancel_at_period_end: update.cancelAtPeriodEnd,
  });
  console.log(`stripe ${event.type} ${event.id}: ${outcome}`);
  return json({ received: true, outcome });
}
