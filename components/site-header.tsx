import Link from "next/link";
import { sessionToken } from "@/lib/session";

export default async function SiteHeader() {
  const signedIn = !!(await sessionToken());
  return (
    <header className="site-header">
      <div className="header-inner">
        <Link href="/" className="brand">
          <span className="brand-mark" aria-hidden />
          Apple MCP
        </Link>
        <nav>
          <Link href="/setup">Setup guide</Link>
          {signedIn ? (
            <Link href="/dashboard" className="btn btn-small">
              Dashboard
            </Link>
          ) : (
            <>
              <Link href="/login">Sign in</Link>
              <Link href="/signup" className="btn btn-small btn-primary">
                Get started
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
