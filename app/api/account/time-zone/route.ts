import { appError, srpc } from "@/lib/db";
import { json } from "@/lib/http";
import { withSession } from "@/lib/account-route";
import { isValidTimeZone } from "@/lib/tz";

export function POST(req: Request) {
  return withSession(req, async (session) => {
    const body = (await req.json().catch(() => ({}))) as { time_zone?: unknown };
    const tz = typeof body.time_zone === "string" ? body.time_zone : "";
    if (!isValidTimeZone(tz)) return json({ error: "Unknown time zone" }, { status: 400 });
    try {
      await srpc("account_set_time_zone", { p_session: session, p_time_zone: tz });
    } catch (err) {
      if (appError(err) === "invalid_time_zone") return json({ error: "Unknown time zone" }, { status: 400 });
      throw err;
    }
    return json({ ok: true, time_zone: tz });
  });
}
