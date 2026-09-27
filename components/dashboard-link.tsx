"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Header link to the dashboard, hidden while you're on it. */
export default function DashboardLink() {
  if (usePathname()?.startsWith("/dashboard")) return null;
  return (
    <Link href="/dashboard" className="nav-link">
      Dashboard
    </Link>
  );
}
