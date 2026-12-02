import { clerkClient } from "@clerk/nextjs/server";
import { withSession } from "@/lib/account-route";
import { appError, srpc } from "@/lib/db";
import { json } from "@/lib/http";

// Delete the signed-in user's account: the database rows first (accounts,
// queue, activity, tokens, iCloud credentials), then the Clerk user so the
// sign-in itself is gone too. Stripe keeps its own billing records.
export function POST(req: Request) {
  return withSession(req, async (session) => {
    try {
      await srpc("account_delete", { p_session: session });
    } catch (err) {
      if (appError(err) === "subscription_active") {
        return json(
          { error: "Your Pro subscription is still active. Cancel it in the billing portal first, then delete your account." },
          { status: 409 },
        );
      }
      throw err;
    }

    const userId = session.slice("clerk:".length);
    try {
      await (await clerkClient()).users.deleteUser(userId);
    } catch (err) {
      // The data is already gone; a leftover Clerk sign-in has no account behind it.
      console.error("account delete: Clerk user not removed", (err as Error).message);
      return json({ ok: true, warning: "Your data was deleted, but we couldn't remove your sign-in. Contact us to finish." });
    }
    return json({ ok: true });
  });
}
