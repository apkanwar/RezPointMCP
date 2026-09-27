import { accountUsage } from "@/lib/activity";
import { json } from "@/lib/http";
import { withSession } from "@/lib/account-route";

// This month's change count, for the Plan & billing page.
export function GET(req: Request) {
  return withSession(req, async (session) => json({ usage: await accountUsage(session) }), false);
}
