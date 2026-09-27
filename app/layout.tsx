import type { ReactNode } from "react";
import "./globals.css";

export const metadata = {
  title: "Apple MCP Connector",
  description: "Connect Claude to Apple Calendar, Reminders and Notes",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
