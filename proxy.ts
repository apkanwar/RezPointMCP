import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

// Attaches Clerk auth to pages and account APIs. Machine endpoints (MCP,
// OAuth token/registration, discovery, Stripe webhook, Mac agent) have their
// own authentication and are excluded so Clerk never touches their requests.
export default clerkMiddleware((_auth, req) => {
  // Production visits to the *.vercel.app address move to the canonical
  // domain (preview deployments keep their own URLs).
  const canonical = process.env.PUBLIC_URL;
  const host = req.headers.get("host") ?? "";
  if (canonical && process.env.VERCEL_ENV === "production" && host.endsWith(".vercel.app")) {
    const target = new URL(req.nextUrl.pathname + req.nextUrl.search, canonical);
    return NextResponse.redirect(target, 308);
  }
});

export const config = {
  matcher: [
    "/((?!_next|agent/|api/mcp|api/stripe/webhook|api/agent|oauth/token|oauth/register|oauth/revoke|\\.well-known|opengraph-image|.*\\.(?:css|js|map|png|jpg|jpeg|gif|svg|ico|webp|txt|xml|sh|woff2?)$).*)",
  ],
};
