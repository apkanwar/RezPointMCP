import { ClerkProvider } from "@clerk/nextjs";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import type { ReactNode } from "react";
import SiteHeader from "@/components/site-header";
import "./globals.css";

export const metadata = {
  title: { default: "RezPointMCP", template: "%s · RezPointMCP" },
  description: "RezPointMCP lets Claude manage your Apple Calendar, Reminders and Notes.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <ClerkProvider signInUrl="/sign-in" signUpUrl="/sign-up" afterSignOutUrl="/">
          <SiteHeader />
          {children}
        </ClerkProvider>
        <footer className="site-footer">
          <p>
            Independent project. Not affiliated with or endorsed by Apple Inc. or Anthropic. Apple, Calendar, Reminders and
            Notes are trademarks of Apple Inc.
          </p>
        </footer>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
