import { cookies } from "next/headers";
import { isAuthError, srpc } from "./db";

export const SESSION_COOKIE = "amcp_session";
const MAX_AGE = 30 * 24 * 3600;

export type Connection = { id: string; client: string; connected_at: string; last_used_at: string | null };

export type Overview = {
  account_id: string;
  email: string;
  agent_configured: boolean;
  agent_last_seen: string | null;
  agent_info: { timeZone?: string; computer?: string; macos?: string; version?: string } | null;
  personal_token_configured: boolean;
  connections: Connection[];
  icloud_apple_id: string | null;
  icloud_connected_at: string | null;
  time_zone: string | null;
  plan: "free" | "pro";
  subscription_status: string | null;
  subscription_period_end: string | null;
  subscription_cancel_at_period_end: boolean;
};

export type QueueItem = { id: string; summary: string; queued_at: string; edited_at: string | null; expires_at: string | null };

export async function sessionToken() {
  return (await cookies()).get(SESSION_COOKIE)?.value;
}

export async function setSessionCookie(token: string) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function clearSessionCookie() {
  (await cookies()).delete(SESSION_COOKIE);
}

/** The signed-in user's overview, or null when there is no valid session. */
export async function currentOverview(): Promise<Overview | null> {
  const token = await sessionToken();
  if (!token) return null;
  try {
    const rows = await srpc<Overview[]>("account_overview", { p_session: token });
    return rows[0] ?? null;
  } catch (err) {
    if (isAuthError(err)) return null;
    throw err;
  }
}

export const AGENT_ONLINE_MS = 2 * 60_000;

export function agentOnline(o: Pick<Overview, "agent_last_seen">) {
  return !!o.agent_last_seen && Date.now() - Date.parse(o.agent_last_seen) < AGENT_ONLINE_MS;
}

/** Only allow same-site relative redirects after sign-in. */
export function safeNext(next: string | null | undefined, fallback = "/dashboard") {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}
