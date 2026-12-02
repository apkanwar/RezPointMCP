import { currentUser } from "@clerk/nextjs/server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { originFromHeaders } from "@/lib/http";
import { MCP_PATH } from "@/lib/oauth";
import { accountQueue } from "@/lib/account-queue";
import { agentOnline, currentAccount, sessionToken, signInUrl } from "@/lib/session";
import { DEFAULT_TAB_KEY, isDashboardTab } from "@/lib/dashboard-tabs";
import Dashboard from "./dashboard";

export const metadata = { title: "Dashboard", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const APPLE_MAIL = /@(icloud|me|mac)\.com$/i;

type Props = { searchParams: Promise<{ upgraded?: string; tab?: string }> };

/**
 * An Apple ID email to prefill for iCloud Calendar. Sign in with Apple shares
 * the Apple ID email (unless the person chose Hide My Email); an iCloud address
 * is almost always an Apple ID too.
 */
async function appleIdHint(user: Awaited<ReturnType<typeof currentUser>>, accountEmail: string) {
  const apple = user?.externalAccounts.find((a) => a.provider.includes("apple"));
  const appleEmail = apple?.emailAddress;
  if (appleEmail && !appleEmail.endsWith("privaterelay.appleid.com")) return { email: appleEmail, viaApple: true };
  if (APPLE_MAIL.test(accountEmail)) return { email: accountEmail, viaApple: !!apple };
  return { email: null, viaApple: !!apple };
}

export default async function DashboardPage({ searchParams }: Props) {
  const params = await searchParams;
  const state = await currentAccount({ sync: true });
  if (state.status === "signed_out") redirect(signInUrl("/dashboard"));
  if (state.status === "unverified") return <VerifyEmail email={state.email} />;
  const overview = state.overview;
  const origin = originFromHeaders(await headers());
  const queue = await accountQueue((await sessionToken())!);
  const user = await currentUser().catch(() => null);
  // ?tab= wins; otherwise the user's chosen default page (Settings), else Setup.
  const saved = user?.unsafeMetadata?.[DEFAULT_TAB_KEY];
  const tab = isDashboardTab(params.tab) ? params.tab : isDashboardTab(saved) ? saved : "setup";

  return (
    <Dashboard
      initial={{ ...overview, agent_online: agentOnline(overview), queue }}
      initialTab={tab}
      connectorUrl={`${origin}${MCP_PATH}`}
      appleId={await appleIdHint(user, overview.email)}
      justUpgraded={params.upgraded === "1"}
    />
  );
}

function VerifyEmail({ email }: { email: string | null }) {
  return (
    <main id="content" className="page narrow">
      <div className="card">
        <h1>Verify your email</h1>
        <p>
          Please verify {email ? <strong>{email}</strong> : "your email address"} before connecting your Apple apps.
          Open your account menu (top right) to resend the verification or change the address.
        </p>
      </div>
    </main>
  );
}
