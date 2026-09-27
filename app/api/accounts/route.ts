import { isAuthError, publicSupabaseConfig, rpc } from "@/lib/db";

type Created = { account_id: string; mcp_token: string; agent_token: string };

// Create an account (requires the admin secret). Returns the connector URL and
// the agent install command. Tokens are only ever shown in this response.
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { admin_secret?: string; label?: string };
  if (!body.admin_secret) return Response.json({ error: "admin_secret is required" }, { status: 400 });

  let rows: Created[];
  try {
    rows = await rpc<Created[]>("create_account", {
      p_admin_secret: body.admin_secret,
      p_label: body.label ?? "",
    });
  } catch (err) {
    if (isAuthError(err)) return Response.json({ error: "Invalid admin secret" }, { status: 403 });
    throw err;
  }
  const { account_id, mcp_token, agent_token } = rows[0];
  const origin = new URL(req.url).origin;
  const { url } = publicSupabaseConfig();

  return Response.json({
    account_id,
    connector_url: `${origin}/api/mcp/${mcp_token}`,
    mcp_token,
    agent_token,
    install_command: `curl -fsSL ${origin}/agent/install.sh | bash -s -- ${origin} ${agent_token}`,
    supabase_url: url,
  });
}
