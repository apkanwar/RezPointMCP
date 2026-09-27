import { srpc } from "@/lib/db";
import { json } from "@/lib/http";
import { withSession } from "@/lib/account-route";

type Ctx = { params: Promise<{ id: string }> };

export async function DELETE(req: Request, { params }: Ctx) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Bad id" }, { status: 400 });
  return withSession(req, async (session) => {
    await srpc("account_revoke_connection", { p_session: session, p_token_id: id });
    return json({ ok: true });
  });
}
