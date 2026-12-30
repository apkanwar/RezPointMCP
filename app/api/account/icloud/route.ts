import { NOT_APP_PASSWORD, normalizeAppPassword } from "@/lib/app-password";
import { encrypt } from "@/lib/crypto";
import { appError, srpc } from "@/lib/db";
import { ICloudAuthError, verifyICloud } from "@/lib/icloud";
import { checkContacts } from "@/lib/icloud-contacts";
import { clientIp, json } from "@/lib/http";
import { withSession } from "@/lib/account-route";
import { isValidTimeZone } from "@/lib/tz";

export const maxDuration = 30;

// Connect iCloud: verify the app-specific password against iCloud CalDAV
// (and check CardDAV for Contacts), then store it encrypted.
export function POST(req: Request) {
  return withSession(req, async (session) => {
    const body = (await req.json().catch(() => ({}))) as { apple_id?: unknown; password?: unknown; time_zone?: unknown };
    const appleId = typeof body.apple_id === "string" ? body.apple_id.trim() : "";
    const entered = typeof body.password === "string" ? body.password.trim() : "";
    if (!appleId || !entered) return json({ error: "Enter your Apple ID and an app-specific password." }, { status: 400 });
    // Never try, store or log anything that could be someone's main Apple Account password.
    const password = normalizeAppPassword(entered);
    if (!password) return json({ error: NOT_APP_PASSWORD }, { status: 400 });

    try {
      // Don't let this endpoint be used to guess Apple ID passwords.
      await srpc("check_rate_limit", {
        p_key: `icloud:${clientIp(req.headers)}`,
        p_max: 10,
        p_window_seconds: 3600,
      });
    } catch (err) {
      if (appError(err) === "rate_limited") {
        return json({ error: "Too many attempts. Please wait an hour and try again." }, { status: 429 });
      }
      throw err;
    }

    let calendars: string[];
    let contacts = false;
    try {
      [calendars, contacts] = await Promise.all([verifyICloud({ appleId, password }), checkContacts({ appleId, password })]);
    } catch (err) {
      if (err instanceof ICloudAuthError) return json({ error: err.message }, { status: 400 });
      return json({ error: `Couldn't reach iCloud: ${(err as Error).message}` }, { status: 502 });
    }

    await srpc("account_set_icloud", { p_session: session, p_apple_id: appleId, p_ciphertext: encrypt(password) });
    if (typeof body.time_zone === "string" && isValidTimeZone(body.time_zone)) {
      await srpc("account_set_time_zone", { p_session: session, p_time_zone: body.time_zone }).catch((err) => {
        if (appError(err) !== "invalid_time_zone") throw err;
      });
    }
    return json({ ok: true, calendars, contacts });
  });
}

export function DELETE(req: Request) {
  return withSession(req, async (session) => {
    await srpc("account_clear_icloud", { p_session: session });
    return json({ ok: true });
  });
}
