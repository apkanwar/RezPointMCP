import { Show } from "@clerk/nextjs";
import Link from "next/link";
import { currentOverview } from "@/lib/session";
import { planInfo } from "@/lib/stripe";
import AccountMenu from "./account-menu";
import DashboardLink from "./dashboard-link";
import PlanButton from "./plan-button";

async function signedInPlan() {
  try {
    const overview = await currentOverview();
    return overview ? planInfo(overview) : null;
  } catch {
    return null;
  }
}

export default async function SiteHeader() {
  const plan = await signedInPlan();

  return (
    <header className="site-header">
      <div className="header-inner">
        <Link href="/" className="brand" aria-label="RezPointMCP home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/mcp-icon.png" alt="" width={32} height={32} />
          <span>
            Rez<span className="brand-accent">Point</span>
          </span>
          <span className="brand-tag">MCP</span>
        </Link>
        <nav>
          <Show
            when="signed-in"
            fallback={
              <Link href="/sign-in" className="btn btn-small btn-primary">
                Sign in
              </Link>
            }
          >
            {plan && <PlanButton info={plan} />}
            <DashboardLink />
            <AccountMenu plan={plan} />
          </Show>
        </nav>
      </div>
    </header>
  );
}
