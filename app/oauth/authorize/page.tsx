import Link from "next/link";
import { redirect } from "next/navigation";
import AuthForm from "@/components/auth-form";
import { redirectWith, validateAuthorize } from "@/lib/oauth";
import { agentOnline, currentOverview } from "@/lib/session";

export const metadata = { title: "Allow access" };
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
      <main className="page narrow">
        <div className="card">
          <h2>Something&rsquo;s not right</h2>
          <p>{result.message}</p>
          <Link href="/setup" className="btn">
            Open the setup guide
          </Link>
        </div>
      </main>
    );
  }

  const here = `/oauth/authorize?${params.toString()}`;
  const overview = await currentOverview();
  const clientName = result.request.client.client_name || "An app";
  // The name is self-declared by the app; the redirect host is what really receives access.
  let returnTo: string;
  try {
    returnTo = new URL(result.request.redirect_uri).host || result.request.redirect_uri;
  } catch {
    returnTo = result.request.redirect_uri;
  }

  if (!overview) {
    return (
      <main className="page narrow">
        <p className="center muted">
          <strong>{clientName}</strong> wants to connect to your Apple apps. Sign in or create an account to continue.
        </p>
        <AuthForm mode="login" next={here} />
      </main>
    );
  }

  return (
    <main className="page narrow">
      <form className="card consent" action="/oauth/authorize/decision" method="post">
        <h2>Allow {clientName} to use your Apple apps?</h2>
        <p className="muted">
          Signed in as {overview.email} · you&rsquo;ll return to <strong>{returnTo}</strong>
        </p>
        <p>{clientName} will be able to:</p>
        <ul className="perms">
          <li>📅 See, add, change and delete Calendar events</li>
          <li>✅ See, add, complete and delete Reminders</li>
          <li>📝 Search, read, write and delete Notes</li>
        </ul>
        {!overview.icloud_apple_id && !agentOnline(overview) && (
          <p className="notice">
            You haven&rsquo;t connected iCloud or a Mac yet. You can allow access now and{" "}
            <Link href="/dashboard" target="_blank">
              finish setup
            </Link>{" "}
            afterwards.
          </p>
        )}
        {[...params.entries()].map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <div className="actions">
          <button type="submit" name="decision" value="deny" className="btn">
            Cancel
          </button>
          <button type="submit" name="decision" value="allow" className="btn btn-primary">
            Allow
          </button>
        </div>
        <p className="hint">You can disconnect at any time from your dashboard.</p>
      </form>
    </main>
  );
}
