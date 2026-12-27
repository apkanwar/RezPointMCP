import { ClerkProvider } from "@clerk/nextjs";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import Link from "next/link";
import type { Metadata } from "next";
import { Montserrat, Rubik } from "next/font/google";
import type { ReactNode } from "react";
import SiteHeader from "@/components/site-header";
import { OPERATOR } from "@/lib/legal";
import { INDEXABLE, SITE_DESCRIPTION, SITE_NAME, SITE_TITLE, SITE_URL } from "@/lib/site";
import "./globals.css";

// Self-hosted at build time, so visitors' browsers never contact Google Fonts.
const montserrat = Montserrat({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-montserrat",
  display: "swap",
});
const rubik = Rubik({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], variable: "--font-rubik", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: SITE_TITLE, template: `%s · ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  keywords: [
    "Claude connector",
    "MCP server",
    "Apple Calendar",
    "Apple Reminders",
    "Apple Notes",
    "iCloud",
    "Claude AI",
    "RezPoint",
  ],
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    locale: "en_US",
  },
  twitter: { card: "summary_large_image", title: SITE_TITLE, description: SITE_DESCRIPTION },
  robots: INDEXABLE ? { index: true, follow: true } : { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${montserrat.variable} ${rubik.variable}`}>
      <body>
        <a className="skip-link" href="#content">
          Skip to content
        </a>
        <ClerkProvider
          signInUrl="/sign-in"
          afterSignOutUrl="/"
          appearance={{
            // Our own logo, instead of the one set in the Clerk dashboard.
            options: { logoImageUrl: "/mcp-icon.png" },
            // Sign-in, sign-up and account screens always use the light theme.
            variables: {
              colorPrimary: "#0099ff",
              colorBackground: "#ffffff",
              colorForeground: "#0d1526",
              colorMutedForeground: "#5b6b8c",
              colorMuted: "#f5f8ff",
              colorInput: "#ffffff",
              colorInputForeground: "#0d1526",
              colorNeutral: "#0d1526",
              colorBorder: "rgba(0, 20, 80, 0.14)",
              fontFamily: "var(--font-montserrat), Montserrat, system-ui, sans-serif",
              borderRadius: "12px",
            },
            elements: {
              // Accounts are deleted from Settings → Delete account, which also removes the
              // user's data and checks billing; hide Clerk's own deletion section.
              profileSection__danger: { display: "none" },
            },
          }}
        >
          <SiteHeader />
          {children}
        </ClerkProvider>
        <footer className="site-footer">
          <p>
            © {new Date().getFullYear()} {OPERATOR}
          </p>
          <nav className="footer-links" aria-label="Help and legal">
            <Link href="/docs">Help</Link>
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
