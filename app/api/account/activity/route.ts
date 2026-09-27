import { accountActivity, accountUsage } from "@/lib/activity";
import { summarize } from "@/lib/actions";
import { json } from "@/lib/http";
import { withSession } from "@/lib/account-route";

// Recent changes for the dashboard's Activity tab, plus this month's usage.
export function GET(req: Request) {
  return withSession(
    req,
    async (session) => {
      const [rows, usage] = await Promise.all([accountActivity(session, 100), accountUsage(session)]);
      return json({
        usage,
        items: rows.map((r) => ({
          id: r.id,
          summary: summarize(r.app, r.action, r.params),
          app: r.app,
          via: r.via,
          undoable: r.undoable,
          undone_at: r.undone_at,
          created_at: r.created_at,
        })),
      });
    },
    false,
  );
}
