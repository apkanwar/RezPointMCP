import { accountMarkUndone, accountUndoRow } from "@/lib/activity";
import { decrypt } from "@/lib/crypto";
import { srpc } from "@/lib/db";
import { json } from "@/lib/http";
import { ICloudAuthError, icloudCalendar } from "@/lib/icloud";
import { withSession } from "@/lib/account-route";
import { isValidTimeZone } from "@/lib/tz";

export const maxDuration = 30;

type Ctx = { icloud_apple_id: string | null; icloud_secret: string | null; time_zone: string | null; agent_info: { timeZone?: string } | null };

// Undo an iCloud Calendar change from the Activity tab (Pro).
export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return withSession(req, async (session) => {
    const { id } = await params;
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Unknown change" }, { status: 400 });

    const row = await accountUndoRow(session, id);
    if (!row) return json({ error: "This change can't be undone anymore." }, { status: 404 });
    if (row.plan !== "pro") return json({ error: "Undo is part of RezPoint Pro." }, { status: 402 });

    const [c] = await srpc<Ctx[]>("account_icloud_context", { p_session: session });
    if (!c?.icloud_apple_id || !c.icloud_secret) {
      return json({ error: "Reconnect iCloud Calendar in the Setup tab to undo this change." }, { status: 409 });
    }
    const macTz = c.agent_info?.timeZone;
    const timeZone = c.time_zone && isValidTimeZone(c.time_zone) ? c.time_zone : macTz && isValidTimeZone(macTz) ? macTz : "UTC";

    try {
      const result = await icloudCalendar.undo(
        { creds: { appleId: c.icloud_apple_id, password: decrypt(c.icloud_secret) }, timeZone },
        row.undo,
      );
      await accountMarkUndone(session, id);
      return json({ ok: true, message: result.undone });
    } catch (err) {
      if (err instanceof ICloudAuthError) {
        return json({ error: "iCloud rejected the saved password. Reconnect iCloud in the Setup tab." }, { status: 409 });
      }
      return json({ error: `Couldn't undo: ${(err as Error).message}` }, { status: 502 });
    }
  });
}
