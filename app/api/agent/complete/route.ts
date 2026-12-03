import { rpc } from "@/lib/db";
import { BadRequest, withAgent } from "@/lib/agent-route";

// The Mac helper reports the result of a claimed command here.
export function POST(req: Request) {
  return withAgent(req, async (token, body) => {
    if (typeof body.command_id !== "string") throw new BadRequest("command_id missing");
    await rpc("agent_complete", {
      p_agent_token: token,
      p_command_id: body.command_id,
      p_ok: body.ok === true,
      p_result: body.result ?? null,
      p_error: typeof body.error === "string" ? body.error : null,
    });
    return { ok: true };
  });
}
