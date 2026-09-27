import { srpc } from "@/lib/db";
import { json, originOf } from "@/lib/http";
import { withSession } from "@/lib/account-route";

// Personal connector URL for MCP clients without OAuth support.
export function POST(req: Request) {
  return withSession(req, async (session) => {
    const token = await srpc<string>("account_rotate_personal_token", { p_session: session });
    return json({ url: `${originOf(req)}/api/mcp/${token}` });
  });
}

export function DELETE(req: Request) {
  return withSession(req, async (session) => {
    await srpc("account_disable_personal_token", { p_session: session });
    return json({ ok: true });
  });
}
