import { srpc } from "@/lib/db";
import { json } from "@/lib/http";
import { withSession } from "@/lib/account-route";
import { accountQueue } from "@/lib/account-queue";
import { type Overview, agentOnline } from "@/lib/session";

export function GET(req: Request) {
  return withSession(
    req,
    async (session) => {
      const [rows, queue, expired] = await Promise.all([
        srpc<Overview[]>("account_overview", { p_session: session }),
        accountQueue(session),
        srpc<{ expired: number; latest: string | null }[]>("account_recent_expired", { p_session: session }),
      ]);
      const o = rows[0];
      return json({ ...o, agent_online: agentOnline(o), queue, recent_expired: expired[0] ?? { expired: 0, latest: null } });
    },
    false,
  );
}
