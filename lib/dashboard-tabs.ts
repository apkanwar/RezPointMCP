// Dashboard tabs, shared by the dashboard and the "default page" setting.

export const DASHBOARD_TABS = ["setup", "queue", "activity", "apps", "faq"] as const;
export type DashboardTab = (typeof DASHBOARD_TABS)[number];

export const TAB_TITLES: Record<DashboardTab, string> = {
  setup: "Setup",
  queue: "Queue",
  activity: "Activity",
  apps: "Connected Apps",
  faq: "FAQ",
};

/** Key in the Clerk user's metadata that holds their default tab. */
export const DEFAULT_TAB_KEY = "defaultTab";

export function isDashboardTab(v: unknown): v is DashboardTab {
  return typeof v === "string" && (DASHBOARD_TABS as readonly string[]).includes(v);
}
