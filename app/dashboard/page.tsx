import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { originFromHeaders } from "@/lib/http";
import { MCP_PATH } from "@/lib/oauth";
import { accountQueue } from "@/lib/account-queue";
import { agentOnline, currentOverview, sessionToken } from "@/lib/session";
import Dashboard from "./dashboard";

export const metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const overview = await currentOverview();
  if (!overview) redirect("/login?next=/dashboard");
  const origin = originFromHeaders(await headers());
  const queue = await accountQueue((await sessionToken())!);

  return (
    <main className="page">
      <div className="dash-head">
        <div>
          <p className="eyebrow">Signed in as {overview.email}</p>
          <h1>Your setup</h1>
        </div>
        <form action="/api/auth/logout" method="post">
          <button type="submit" className="btn btn-small">
            Sign out
          </button>
        </form>
      </div>
      <Dashboard initial={{ ...overview, agent_online: agentOnline(overview), queue }} connectorUrl={`${origin}${MCP_PATH}`} />
    </main>
  );
}
