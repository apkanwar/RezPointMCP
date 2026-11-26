import { ClerkProvider } from "@clerk/nextjs";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import SiteHeader from "@/components/site-header";
import { INDEXABLE, SITE_DESCRIPTION, SITE_NAME, SITE_TITLE, SITE_URL } from "@/lib/site";
import "./globals.css";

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
