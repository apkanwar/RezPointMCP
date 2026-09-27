import { ClerkProvider } from "@clerk/nextjs";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import Link from "next/link";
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
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700;800&family=Rubik:wght@400;500;600;700;800&display=swap"
        />
      </head>
      <body>
        <ClerkProvider
          signInUrl="/sign-in"
          afterSignOutUrl="/"
          appearance={{
            // CSS variables, so Clerk follows the site's light and dark themes.
            variables: {
              colorPrimary: "var(--accent)",
              colorBackground: "var(--card)",
              colorForeground: "var(--fg)",
              colorMutedForeground: "var(--muted)",
              colorMuted: "var(--surface-2)",
              colorInput: "var(--surface-2)",
              colorInputForeground: "var(--fg)",
              colorNeutral: "var(--fg)",
              colorBorder: "var(--line-strong)",
              colorDanger: "var(--danger)",
              fontFamily: "Montserrat, system-ui, sans-serif",
              borderRadius: "12px",
            },
          }}
        >
          <SiteHeader />
          {children}
        </ClerkProvider>
        <footer className="site-footer">
          <p>© {new Date().getFullYear()} RezPoint</p>
          <nav className="footer-links" aria-label="Legal">
            <Link href="/privacy">Privacy Policy</Link>
            <Link href="/terms">Terms of Service</Link>
          </nav>
        </footer>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
