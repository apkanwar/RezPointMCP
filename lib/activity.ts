import type { CalendarUndo } from "./icloud";
import { rpc, srpc } from "./db";

// Activity log (what Claude changed) and the Free plan's monthly change limit.

export type ActivityApp = "calendar" | "reminders" | "notes" | "contacts";

export type ActivityRow = {
  id: string;
  app: ActivityApp;
  action: string;
  params: Record<string, unknown>;
  via: "icloud" | "mac";
  undoable: boolean;
  undone_at: string | null;
  created_at: string;
};

export type UndoRow = {
  id: string;
  app: ActivityApp;
  action: string;
  params: Record<string, unknown>;
  undo: CalendarUndo;
  plan: "free" | "pro";
};

export type Usage = { allowed?: boolean; used: number; change_limit: number; plan: "free" | "pro"; resets_on: string };

// ------------------------------------------------------------ MCP (token)

export async function consumeChange(token: string) {
  const [row] = await rpc<Usage[]>("usage_consume", { p_mcp_token: token });
  return row;
}

export function recordActivity(
  token: string,
  app: ActivityApp,
  action: string,
  params: Record<string, unknown>,
  undo: CalendarUndo | null,
) {
  return rpc<string>("activity_record", {
    p_mcp_token: token,
    p_app: app,
    p_action: action,
    p_params: params,
    p_undo: undo,
  });
}

export function listActivity(token: string, limit = 20) {
  return rpc<ActivityRow[]>("activity_list", { p_mcp_token: token, p_limit: limit });
}

export async function activityForUndo(token: string, id: string | null) {
  const [row] = await rpc<UndoRow[]>("activity_for_undo", { p_mcp_token: token, p_activity: id });
  return row ?? null;
}

export function markUndone(token: string, id: string) {
  return rpc<boolean>("activity_mark_undone", { p_mcp_token: token, p_activity: id });
}

// ------------------------------------------------------ dashboard (session)

export function accountActivity(session: string, limit = 50) {
  return srpc<ActivityRow[]>("account_activity", { p_session: session, p_limit: limit });
}

export async function accountUndoRow(session: string, id: string) {
  const [row] = await srpc<UndoRow[]>("account_activity_for_undo", { p_session: session, p_activity: id });
  return row ?? null;
}

export function accountMarkUndone(session: string, id: string) {
  return srpc<boolean>("account_activity_mark_undone", { p_session: session, p_activity: id });
}

export async function accountUsage(session: string) {
  const [row] = await srpc<Usage[]>("account_usage", { p_session: session });
  return row ?? null;
}

// ----------------------------------------------------------------- display

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-10-01" -> "Oct 1" */
export function shortDate(date: string) {
  const [, m, d] = date.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}`;
}

export function limitMessage(u: Usage, origin: string) {
  return `You've used all ${u.change_limit} free changes for this month (resets ${shortDate(u.resets_on)}). Looking things up still works. RezPoint Pro removes the limit: ${origin}/dashboard`;
}
