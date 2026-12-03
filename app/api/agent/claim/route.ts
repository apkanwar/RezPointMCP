import { rpc } from "@/lib/db";
import { withAgent } from "@/lib/agent-route";

// The Mac helper polls here for queued commands (claims up to 5 at a time).
export function POST(req: Request) {
  return withAgent(req, async (token, body) => {
    const limit = Math.min(Math.max(Math.trunc(Number(body.limit) || 5), 1), 5);
    const info = body.agent_info && typeof body.agent_info === "object" ? body.agent_info : null;
    return (await rpc<unknown[]>("agent_claim", { p_agent_token: token, p_agent_info: info, p_limit: limit })) ?? [];
  });
}
