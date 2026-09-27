import { rpc } from "./db";

export type App = "calendar" | "reminders" | "notes" | "system";

export type CommandRow = {
  id: string;
  app: App;
  action: string;
  status: "pending" | "claimed" | "succeeded" | "failed" | "expired";
  result: unknown;
  error: string | null;
  created_at: string;
  completed_at: string | null;
};

export type AccountStatus = {
  label: string;
  agent_last_seen: string | null;
  agent_info: Record<string, unknown> | null;
  pending_commands: number;
};

// Vercel functions on this project are allowed 60s; leave headroom.
const WAIT_MS = 45_000;
const AGENT_STALE_MS = 2 * 60_000;

export async function getCommand(token: string, id: string) {
  const rows = await rpc<CommandRow[]>("get_command", { p_mcp_token: token, p_command_id: id });
  return rows[0] ?? null;
}

export async function getStatus(token: string) {
  const rows = await rpc<AccountStatus[]>("account_status", { p_mcp_token: token });
  const row = rows[0];
  const lastSeen = row?.agent_last_seen ? Date.parse(row.agent_last_seen) : 0;
  return { ...row, agent_online: Date.now() - lastSeen < AGENT_STALE_MS };
}

/** Queue a command for the user's Mac and wait (bounded) for the agent to finish it. */
export async function runOnMac(token: string, app: App, action: string, params: Record<string, unknown>) {
  const id = await rpc<string>("enqueue_command", {
    p_mcp_token: token,
    p_app: app,
    p_action: action,
    p_params: params,
  });

  const deadline = Date.now() + WAIT_MS;
  let delay = 400;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, delay));
    delay = Math.min(delay * 1.5, 2_000);
    const cmd = await getCommand(token, id);
    if (cmd && cmd.status !== "pending" && cmd.status !== "claimed") return cmd;
  }
  return (await getCommand(token, id)) ?? { id, status: "pending" as const };
}
