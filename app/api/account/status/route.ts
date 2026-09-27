import { srpc } from "@/lib/db";
import { json } from "@/lib/http";
import { withSession } from "@/lib/account-route";
import { type Overview, agentOnline } from "@/lib/session";

export function GET(req: Request) {
  return withSession(
    req,
    async (session) => {
      const rows = await srpc<Overview[]>("account_overview", { p_session: session });
      const o = rows[0];
      return json({ ...o, agent_online: agentOnline(o) });
    },
    false,
  );
}
