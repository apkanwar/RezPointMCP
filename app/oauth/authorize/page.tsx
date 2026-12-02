import Link from "next/link";
import { redirect } from "next/navigation";
import { redirectWith, validateAuthorize } from "@/lib/oauth";
import { agentOnline, currentAccount, signInUrl } from "@/lib/session";
import ConsentForm from "./consent-form";

export const metadata = { title: "Allow access", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function AuthorizePage({ searchParams }: Props) {
  const raw = await searchParams;
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(raw)) if (typeof v === "string") params.set(k, v);

  const result = await validateAuthorize(params);
  if (!result.ok) {
    if (result.kind === "redirect") {
      redirect(redirectWith(result.redirect_uri, { error: result.error, error_description: result.description, state: result.state }));
    }
    return (
      <main id="content" className="page narrow">
        <div className="card">
          <h1>Something&rsquo;s not right</h1>
          <p>{result.message}</p>
          <Link href="/dashboard" className="btn">
            Open your dashboard
          </Link>
        </div>
      </main>
    );
  }

  const here = `/oauth/authorize?${params.toString()}`;
  const state = await currentAccount();
  const clientName = result.request.client.client_name || "An app";
  // The name is self-declared by the app; the redirect host is what really receives access.
  let returnTo: string;
  try {
    returnTo = new URL(result.request.redirect_uri).host || result.request.redirect_uri;
  } catch {
    returnTo = result.request.redirect_uri;
  }

  if (state.status === "signed_out") redirect(signInUrl(here));
  if (state.status === "unverified") {
    return (
      <main id="content" className="page narrow">
        <div className="card">
          <h1>Verify your email first</h1>
          <p>
            Before {clientName} can connect, please verify {state.email ? <strong>{state.email}</strong> : "your email"}.
            Use the account menu at the top right, then come back and try connecting again.
          </p>
        </div>
      </main>
    );
  }
  const overview = state.overview;

  return (
    <main id="content" className="page narrow">
      <ConsentForm
        clientName={clientName}
        email={overview.email}
        returnTo={returnTo}
        needsSetup={!overview.icloud_apple_id && !agentOnline(overview)}
        params={[...params.entries()]}
      />
    </main>
  );
}
