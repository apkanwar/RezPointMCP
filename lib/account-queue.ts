import { summarize } from "./actions";
import { srpc } from "./db";
import type { QueuedCommand } from "./queue";
import type { QueueItem } from "./session";

/** Pending Mac changes for the signed-in user, with plain-language summaries. */
export async function accountQueue(session: string): Promise<QueueItem[]> {
  const rows = await srpc<QueuedCommand[]>("account_queue", { p_session: session });
  return rows.map((c) => ({
    id: c.id,
    summary: summarize(c.app, c.action, c.params),
    queued_at: c.created_at,
    edited_at: c.updated_at,
    expires_at: c.expires_at,
  }));
}
