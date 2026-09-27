import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { originFromHeaders } from "@/lib/http";
import { MCP_PATH } from "@/lib/oauth";
import { accountQueue } from "@/lib/account-queue";
import { PRO_PRICE_LABEL, portalUrl, upgradeUrl } from "@/lib/stripe";
import { SignOutButton } from "@clerk/nextjs";
import { agentOnline, currentAccount, sessionToken, signInUrl } from "@/lib/session";
import Dashboard from "./dashboard";

export const metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ upgraded?: string }> };

export default async function DashboardPage({ searchParams }: Props) {
  const justUpgraded = (await searchParams).upgraded === "1";
  const state = await currentAccount({ sync: true });
  if (state.status === "signed_out") redirect(signInUrl("/dashboard"));
  if (state.status === "unverified") return <VerifyEmail email={state.email} />;
  const overview = state.overview;
  const origin = originFromHeaders(await headers());
  const queue = await accountQueue((await sessionToken())!);

  return (
    <main className="page">
      <div className="dash-head">
        <div>
          <p className="eyebrow">Signed in as {overview.email}</p>
          <h1>Your setup</h1>
        </div>
        <SignOutButton>
          <button type="button" className="btn btn-small">
            Sign out
          </button>
        </SignOutButton>
      </div>
      <Dashboard
        initial={{ ...overview, agent_online: agentOnline(overview), queue }}
        connectorUrl={`${origin}${MCP_PATH}`}
        billing={{
          upgradeUrl: upgradeUrl(overview.account_id, overview.email),
          portalUrl: portalUrl(overview.email),
          priceLabel: PRO_PRICE_LABEL,
          justUpgraded,
        }}
      />
    </main>
  );
}

function VerifyEmail({ email }: { email: string | null }) {
  return (
    <main className="page narrow">
      <div className="card">
        <h2>Verify your email</h2>
        <p>
          Please verify {email ? <strong>{email}</strong> : "your email address"} before connecting your Apple apps.
          Open your account menu (top right) to resend the verification or change the address.
        </p>
      </div>
    </main>
  );
}
