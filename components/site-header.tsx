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
        <Link href="/" className="brand" aria-label="RezPoint MCP home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/mcp-icon.png" alt="" width={28} height={28} />
          <span className="brand-text">
            RezPoint <span className="brand-sub">MCP</span>
          </span>
        </Link>
        <nav aria-label="Main">
          <Show
            when="signed-in"
            fallback={
              <>
                <Link href="/#how" className="hide-narrow">
                  How it works
                </Link>
                <Link href="/#pricing">Pricing</Link>
                <Link href="/sign-in" className="btn btn-small btn-primary">
                  Sign in
                </Link>
              </>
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
