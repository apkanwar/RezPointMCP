import { srpc } from "@/lib/db";
import { json, originOf } from "@/lib/http";
import { withSession } from "@/lib/account-route";

// Issue a fresh agent token (disconnects any Mac using the previous one).
export function POST(req: Request) {
  return withSession(req, async (session) => {
    const token = await srpc<string>("account_rotate_agent_token", { p_session: session });
    const origin = originOf(req);
    return json({ install_command: `curl -fsSL ${origin}/agent/install.sh | bash -s -- ${origin} ${token}` });
  });
}
