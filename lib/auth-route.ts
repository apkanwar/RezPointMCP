import { appError, srpc } from "./db";
import { clientIp, isSameOrigin, json } from "./http";
import { setSessionCookie } from "./session";

const MESSAGES: Record<string, string> = {
  invalid_email: "Please enter a valid email address.",
  weak_password: "Use a password with at least 8 characters.",
  email_taken: "An account with this email already exists. Try signing in instead.",
  invalid_credentials: "That email and password don't match.",
  locked: "Too many attempts. Please wait 15 minutes and try again.",
  rate_limited: "Too many attempts from your network. Please try again later.",
};

/** Shared handler for sign-up and sign-in. */
export async function credentialsRoute(req: Request, fn: "auth_signup" | "auth_login") {
  if (!isSameOrigin(req)) return json({ error: "Cross-site request blocked" }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { email?: unknown; password?: unknown };
  const email = typeof body.email === "string" ? body.email : "";
  const password = typeof body.password === "string" ? body.password : "";

  let result: { session_token: string | null; error: string | null };
  try {
    const rows = await srpc<{ session_token: string | null; error: string | null }[]>(fn, {
      p_email: email,
      p_password: password,
      p_ip: clientIp(req.headers),
    });
    result = rows[0];
  } catch (err) {
    const code = appError(err);
    if (code === "rate_limited") return json({ error: MESSAGES.rate_limited }, { status: 429 });
    throw err;
  }
  if (!result.session_token) {
    return json({ error: MESSAGES[result.error ?? ""] ?? "Something went wrong." }, { status: 400 });
  }
  await setSessionCookie(result.session_token);
  return json({ ok: true });
}
