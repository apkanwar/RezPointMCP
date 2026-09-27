import { Show, UserButton } from "@clerk/nextjs";
import Link from "next/link";

export default function SiteHeader() {
  return (
    <header className="site-header">
      <div className="header-inner">
        <Link href="/" className="brand" aria-label="RezPointMCP home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="" width={30} height={30} />
          <span>
            Rez<span className="brand-accent">Point</span>
          </span>
          <span className="brand-tag">MCP</span>
        </Link>
        <nav>
          <Link href="/setup">Setup guide</Link>
          <Show
            when="signed-in"
            fallback={
              <>
                <Link href="/sign-in">Sign in</Link>
                <Link href="/sign-up" className="btn btn-small btn-primary">
                  Get started
                </Link>
              </>
            }
          >
            <Link href="/dashboard" className="btn btn-small">
              Dashboard
            </Link>
            <UserButton />
          </Show>
        </nav>
      </div>
    </header>
  );
}
