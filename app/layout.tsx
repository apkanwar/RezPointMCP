import { ClerkProvider } from "@clerk/nextjs";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import Link from "next/link";
import type { Metadata, Viewport } from "next";
import { Public_Sans, Rubik } from "next/font/google";
import type { ReactNode } from "react";
import SiteHeader from "@/components/site-header";
import { CONTACT_EMAIL, JURISDICTION, MAIN_SITE_URL, OPERATOR } from "@/lib/legal";
import { INDEXABLE, SITE_DESCRIPTION, SITE_NAME, SITE_TITLE, SITE_URL } from "@/lib/site";
import "./globals.css";

// Self-hosted at build time, so visitors' browsers never contact Google Fonts.
const rubik = Rubik({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-rubik", display: "swap" });
const publicSans = Public_Sans({ subsets: ["latin"], variable: "--font-public-sans", display: "swap" });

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

export const viewport: Viewport = { themeColor: "#0e131d", colorScheme: "dark" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${rubik.variable} ${publicSans.variable}`}>
      <body>
        <a className="skip-link" href="#content">
          Skip to content
        </a>
        <ClerkProvider
          signInUrl="/sign-in"
          afterSignOutUrl="/"
          appearance={{
            // Clerk's sign-in and account screens use a light card on the dark site.
            variables: {
              colorPrimary: "#0a6bd6",
              colorBackground: "#ffffff",
              colorForeground: "#0d1526",
              colorMutedForeground: "#4f5d78",
              colorMuted: "#f3f5f9",
              colorInput: "#ffffff",
              colorInputForeground: "#0d1526",
              colorNeutral: "#0d1526",
              colorBorder: "rgba(13, 21, 38, 0.16)",
              fontFamily: "var(--font-public-sans), system-ui, sans-serif",
              borderRadius: "10px",
            },
          }}
        >
          <SiteHeader />
          {children}
        </ClerkProvider>
        <footer className="site-footer">
          <div className="footer-inner">
            <div className="footer-id">
              <p className="footer-brand">RezPoint MCP</p>
              <p>
                © {new Date().getFullYear()} {OPERATOR} · {JURISDICTION}
              </p>
            </div>
            <nav className="footer-links" aria-label="Footer">
              <Link href="/privacy">Privacy</Link>
              <Link href="/terms">Terms</Link>
              <a href={`mailto:${CONTACT_EMAIL}`}>Contact</a>
              <a href={MAIN_SITE_URL}>rezpoint.xyz</a>
            </nav>
            <p className="footer-note">
              Apple, iCloud, Calendar, Reminders and Notes are trademarks of Apple Inc. Claude is a trademark of
              Anthropic. RezPoint MCP is an independent product and isn&rsquo;t affiliated with or endorsed by Apple or
              Anthropic.
            </p>
          </div>
        </footer>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
