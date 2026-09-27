import { clerkMiddleware } from "@clerk/nextjs/server";

// Attaches Clerk auth to pages and account APIs. Machine endpoints (MCP,
// OAuth token/registration, discovery, Stripe webhook, Mac agent) have their
// own authentication and are excluded so Clerk never touches their requests.
export default clerkMiddleware();

export const config = {
  matcher: [
    "/((?!_next|agent/|api/mcp|api/stripe|api/agent|oauth/token|oauth/register|oauth/revoke|\\.well-known|.*\\.(?:css|js|map|png|jpg|jpeg|gif|svg|ico|webp|txt|sh|woff2?)$).*)",
  ],
};
