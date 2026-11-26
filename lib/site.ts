// Canonical public address and the copy used for search results and link previews.
export const SITE_URL = (process.env.PUBLIC_URL ?? "https://mcp.rezpoint.xyz").replace(/\/$/, "");
export const SITE_NAME = "RezPoint MCP";
export const SITE_TITLE = "RezPoint MCP: Claude connector for Apple Calendar, Reminders & Notes";
export const SITE_DESCRIPTION =
  "Connect Claude to Apple Calendar, Reminders, Notes and Contacts. Ask in plain words to add events, invite people, find free time and tick off reminders, from any device. Free to start.";

/** Only production should be indexed; previews and local builds stay out of search. */
export const INDEXABLE = process.env.VERCEL_ENV === "production";
