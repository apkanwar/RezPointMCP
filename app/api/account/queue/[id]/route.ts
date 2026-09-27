import { srpc } from "@/lib/db";
import { json } from "@/lib/http";
import { withSession } from "@/lib/account-route";

type Ctx = { params: Promise<{ id: string }> };

// Cancel a change that's still waiting for the Mac.
export async function DELETE(req: Request, { params }: Ctx) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Bad id" }, { status: 400 });
  return withSession(req, async (session) => {
    const ok = await srpc<boolean>("account_queue_cancel", { p_session: session, p_command_id: id });
    if (!ok) return json({ error: "That change already ran or was cancelled." }, { status: 409 });
    return json({ ok: true });
  });
}
