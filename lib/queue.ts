import { rpc } from "./db";

export type App = "calendar" | "reminders" | "notes" | "system";

export type CommandRow = {
  id: string;
  app: App;
  action: string;
  status: "pending" | "claimed" | "succeeded" | "failed" | "expired" | "cancelled";
  result: unknown;
  error: string | null;
  created_at: string;
  completed_at: string | null;
};

export type QueuedCommand = {
  id: string;
  app: App;
  action: string;
  params: Record<string, unknown>;
  created_at: string;
  updated_at: string | null;
  expires_at: string | null;
};

// Vercel functions on this project are allowed 60s; leave headroom.
const WAIT_MS = 45_000;

export async function getCommand(token: string, id: string) {
  const rows = await rpc<CommandRow[]>("get_command", { p_mcp_token: token, p_command_id: id });
  return rows[0] ?? null;
}

export function listQueue(token: string) {
  return rpc<QueuedCommand[]>("queue_list", { p_mcp_token: token });
}

/** Replace a pending command's params. Null when it's no longer pending. */
export async function updateQueued(token: string, id: string, params: Record<string, unknown>) {
  const rows = await rpc<QueuedCommand[]>("queue_update", { p_mcp_token: token, p_command_id: id, p_params: params });
  return rows[0] ?? null;
}

export function cancelQueued(token: string, id: string) {
  return rpc<boolean>("queue_cancel", { p_mcp_token: token, p_command_id: id });
}

/**
 * Queue a command for the user's Mac. When `wait` is set, wait (bounded) for
 * the helper to finish it; otherwise return as soon as it's queued.
 */
export async function runOnMac(
  token: string,
  app: App,
  action: string,
  params: Record<string, unknown>,
  opts: { isRead: boolean; wait: boolean },
) {
  const [queued] = await rpc<{ id: string; expires_at: string | null }[]>("enqueue_command", {
    p_mcp_token: token,
    p_app: app,
    p_action: action,
    p_params: params,
    p_is_read: opts.isRead,
  });

  const pending = { id: queued.id, status: "pending" as const, expires_at: queued.expires_at };
  if (!opts.wait) return pending;

  const deadline = Date.now() + WAIT_MS;
  let delay = 400;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, delay));
    delay = Math.min(delay * 1.5, 2_000);
    const cmd = await getCommand(token, queued.id);
    if (cmd && cmd.status !== "pending" && cmd.status !== "claimed") return { ...cmd, expires_at: queued.expires_at };
  }
  const cmd = await getCommand(token, queued.id);
  return cmd ? { ...cmd, expires_at: queued.expires_at } : pending;
}
