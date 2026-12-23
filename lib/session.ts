import { auth, currentUser } from "@clerk/nextjs/server";
import { isAuthError, srpc } from "./db";

export type Connection = { id: string; client: string; connected_at: string; last_used_at: string | null };

export type Overview = {
  account_id: string;
  email: string;
  agent_configured: boolean;
  agent_last_seen: string | null;
  agent_info: {
    timeZone?: string;
    computer?: string;
    macos?: string;
    version?: string;
    /** Checklists in Notes, since helper 0.6.0. What each one means is in public/agent/rezpointmcp-agent.js. */
    checklists?: "unsupported" | "missing" | "asking" | "blocked" | "ready";
    checklists_error?: string | null;
  } | null;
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

/**
 * The account identifier passed to server-secret gated RPCs: 'clerk:<userId>'
 * for a signed-in Clerk user. Only this server can call those RPCs.
 */
export async function sessionToken() {
  const { userId } = await auth();
  return userId ? `clerk:${userId}` : undefined;
}

async function overviewFor(session: string) {
  try {
    const rows = await srpc<Overview[]>("account_overview", { p_session: session });
    return rows[0] ?? null;
  } catch (err) {
    if (isAuthError(err)) return null;
    throw err;
  }
}

export type AccountState =
  | { status: "signed_out" }
  | { status: "unverified"; email: string | null }
  | { status: "ok"; overview: Overview };

/**
 * The signed-in user's account. Creates it on first visit, and with `sync`
 * refreshes the email from Clerk. Requires a verified email address.
 */
export async function currentAccount(opts: { sync?: boolean } = {}): Promise<AccountState> {
  const session = await sessionToken();
  if (!session) return { status: "signed_out" };

  if (!opts.sync) {
    const existing = await overviewFor(session);
    if (existing) return { status: "ok", overview: existing };
  }

  const user = await currentUser();
  if (!user) return { status: "signed_out" };
  const primary = user.primaryEmailAddress;
  if (!primary || primary.verification?.status !== "verified") {
    return { status: "unverified", email: primary?.emailAddress ?? null };
  }
  await srpc("account_for_clerk", { p_clerk_user_id: user.id, p_email: primary.emailAddress });
  const overview = await overviewFor(session);
  return overview ? { status: "ok", overview } : { status: "signed_out" };
}

export async function currentOverview() {
  const state = await currentAccount();
  return state.status === "ok" ? state.overview : null;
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

export function signInUrl(returnTo: string) {
  return `/sign-in?redirect_url=${encodeURIComponent(safeNext(returnTo))}`;
}
