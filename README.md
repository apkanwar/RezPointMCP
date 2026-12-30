# RezPointMCP

A remote [Model Context Protocol](https://modelcontextprotocol.io) server that lets Claude (or any MCP client) read and update **Apple Calendar**, **Reminders** and **Notes** from a plain-language prompt, for example:

> "Move my dentist appointment to Thursday at 4, remind me the day before to confirm, and add a note with the questions I want to ask."

**Live:** https://mcp.rezpoint.xyz. The connector URL for Claude is `https://mcp.rezpoint.xyz/api/mcp`. Production visits to the old `*.vercel.app` address redirect there; machine endpoints work on both addresses.

## Platforms

Add the connector once and it follows your Claude account: claude.ai in any browser, the Mac and Windows apps, and the iPhone and iPad apps.

- **Calendar** connects **directly to iCloud** over CalDAV using an app-specific password, so no Mac is needed.
- **Contacts** use the same app-specific password over CardDAV (`contacts.icloud.com`). Contacts are looked up when Claude asks and never stored. They're used to find guests' email addresses for invitations.
- **Reminders and Notes** have no public iCloud API, since Apple syncs them over private CloudKit. They go through the optional **Mac helper** described below. iCloud then syncs the changes to your iPhone and iPad.

## How it works

Apple has no web API for Notes or Reminders. This project uses a small agent on your Mac that runs each request locally through AppleScript (JavaScript for Automation):

```
Claude ──MCP──▶ Vercel (Next.js, /api/mcp/<token>) ──▶ Supabase (command queue)
                        ▲
                        └─ /api/agent/claim, /api/agent/complete
                           Mac agent (launchd + osascript): polls, runs, reports result
```

1. Claude calls a tool such as `calendar_create_event` on the Vercel-hosted MCP server.
2. The server queues the command in Supabase and waits up to ~45s for the result.
3. The agent on your Mac claims the command through the Vercel app, runs it against Calendar, Reminders or Notes, and writes the result back.
4. The server returns the result to Claude. If the Mac is asleep, a change stays queued (24 hours on Free, until the Mac is back on Pro; lookups are skipped after 2 minutes), and Claude can check on it with `check_command`.

Your calendars, reminders and notes stay in iCloud and on your Mac. The queue holds the parameters and results of each command (including lookups, such as a note's text) until the Mac reports back; finished changes are deleted after 7 days and finished lookups after 1 day.

## Free and Pro

| | Free | Pro |
| --- | --- | --- |
| Changes per month (creates, edits, deletes; lookups don't count) | 200 | Unlimited |
| Mac queue | waits 24 hours | waits until the Mac is back |
| Activity history | 7 days | 30 days |
| Undo (iCloud Calendar changes) | – | ✓ |
| Contacts, invitations, find a free time | ✓ | ✓ |
| Price | Free | `PRO_PRICE_LABEL` monthly or `PRO_ANNUAL_PRICE_LABEL` yearly |

- **Monthly allowance:** `usage_consume` counts each change in the database (per UTC month) before it runs. Free accounts get a friendly error past 200, which says when it resets.
- **Activity log:** iCloud changes are recorded by the server, along with the data needed to undo them. Mac changes are recorded by a trigger when the helper reports success. Rows older than 30 days are deleted by the daily cleanup job.
- **Undo:**
  - Covers iCloud Calendar create, update and delete: the event is removed, restored from the saved copy, or re-created.
  - Mac changes are listed but can't be undone.
  - Available from the dashboard's Activity tab, or by saying "undo that" to Claude.

## Queue and plans (Mac helper)

When the Mac is offline, changes to Reminders and Notes (and Calendar, if it isn't connected through iCloud) wait in a queue and run in order a few seconds after the Mac comes back.

| Plan | Queued changes wait |
| --- | --- |
| Free | up to 24 hours |
| Pro | until the Mac is back, however long that takes |

- **Lookups aren't queued while the Mac is offline.** Asking "what's on my list?" returns the changes still waiting, so Claude can show them straight away.
- **Waiting changes can be edited instead of duplicated.** `queue_list` shows them, `queue_update` edits one (for example 6 a.m. → 7 a.m.), and `queue_cancel` drops one. Edits are checked against the original tool's input schema. They're refused once the Mac has picked the change up, so a change never runs half-edited.
- **Dashboard:** the *Queue* tab lists pending changes with a Cancel button.
- **Enforcement:** expiry is decided in the database from the account's plan, so a client can't extend it.

### Billing (Stripe)

Pro is sold through Stripe. **Production uses the live "MCP" account**. Preview and development deployments use the test-mode "MCP sandbox" account, so test purchases never touch live billing.

- **Upgrade to Pro** in the header opens a modal with the Pro benefits. *Continue to checkout* shows Stripe's embedded Checkout inside the modal when `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY` and `STRIPE_PRO_PRICE_ID` are set; otherwise it falls back to the Payment Link. Either way the account id is passed as `client_reference_id`.
- **Pro** members see a *Pro* button in the header; its *Manage subscription* link opens Stripe's hosted customer portal, where people can cancel (at the end of the period), update their card or see invoices.
- **Webhook:** Stripe sends `checkout.session.completed` and `customer.subscription.created/updated/deleted` to `/api/stripe/webhook`. The app verifies the `Stripe-Signature` HMAC itself and calls `stripe_apply_event`.
  - Events are idempotent by event id and ordered by event time.
  - `active`, `trialing` and `past_due` mean Pro. Anything else means Free.
  - On upgrade, changes already waiting stop expiring. On downgrade, they get 24 hours.
- **The API key is optional.** Without it the app only uses the webhook signing secret and the two public URLs:

| Env var | Value |
| --- | --- |
| `STRIPE_WEBHOOK_SECRET` | signing secret of the webhook endpoint |
| `STRIPE_PAYMENT_LINK_URL` | Pro Payment Link |
| `STRIPE_PORTAL_URL` | customer portal login link |
| `PRO_PRICE_LABEL` | optional, defaults to `US$4.99/month` |
| `STRIPE_SECRET_KEY` | optional: restricted key with *Checkout Sessions: Write*, enables in-page checkout |
| `STRIPE_PUBLISHABLE_KEY` | optional: publishable key of the same account |
| `STRIPE_PRO_PRICE_ID` | Pro monthly price for in-page checkout |
| `STRIPE_PRO_ANNUAL_PRICE_ID` | optional: Pro yearly price; shows the Monthly/Yearly switch |
| `PRO_ANNUAL_PRICE_LABEL` | optional, defaults to `US$49/year` |

To test a purchase, use a preview deployment and card `4242 4242 4242 4242` with any future expiry date and any CVC. The Stripe env vars are scoped per Vercel environment: live values on Production, test values on Preview and Development.

Accounts can still be switched manually, for example for comps:

```sql
update public.accounts a set plan = 'pro'
from public.users u where u.id = a.user_id and lower(u.email) = lower('person@example.com');
```

## Tools

| App | Tools |
| --- | --- |
| Status | `apple_status` (what's connected, whether the Mac is online, the time zone and local time, the plan and the queue size), `check_command` |
| Activity | `activity_recent`, `undo_change` (Pro) |
| Queue | `queue_list`, `queue_update`, `queue_cancel` |
| Calendar | `calendar_list_calendars`, `calendar_list_events`, `calendar_create_event`, `calendar_update_event` (both take `attendees`: emails or contact names, iCloud sends the invitations; and `repeat`, e.g. weekly on Mon/Wed until a date), `calendar_delete_event`, `calendar_find_free_time` |
| Contacts (iCloud) | `contacts_search`, `contacts_create`, `contacts_update` |
| Reminders | `reminders_list_lists`, `reminders_list`, `reminders_create`, `reminders_update` (including complete or move; both take `repeat`, which needs a due date and Mac helper 0.3.0+), `reminders_delete` |
| Notes | `notes_list_folders`, `notes_search`, `notes_get`, `notes_create`, `notes_update` (rename, replace, append or move), `notes_delete`. Lines starting with `- [ ] ` or `- [x] ` become a checklist (see [Checklists in Notes](#checklists-in-notes)) |

Every tool has a `title` and hints. Following Claude's directory rules, anything that changes or deletes an existing item has `destructiveHint: true`; tools that only add something have `false`.

## Setup (for users)

The public guide is at `/docs` (`app/docs/page.tsx`), which is also the documentation link for Claude's connector directory.

Sign in, then follow the **Setup** tab on the dashboard. In short:

1. **Sign in** at `/sign-in`. One page handles both new and returning people (Clerk's combined sign-in-or-up flow, including Google and Apple), and the email must be verified before Claude can connect.
2. **Connect your Apple account** on the dashboard:
   - **iCloud Calendar (no Mac):** create an app-specific password at account.apple.com (*Sign-In and Security → App-Specific Passwords*), then enter it with your Apple ID. RezPoint receives this key; the form refuses anything that isn't in Apple's app-specific format, so a main Apple Account password isn't sent. It's checked against iCloud and stored encrypted.
   - **Mac helper (optional, adds Reminders and Notes):** click **Get install command**, paste it into Terminal, and click **OK** when macOS asks whether *osascript* may control Calendar, Reminders and Notes.
3. **Add the connector in Claude:** *Settings → Connectors → Add custom connector*, name it **RezPointMCP**, URL `https://mcp.rezpoint.xyz/api/mcp`. Claude opens a sign-in window. Sign in and click **Allow**.
4. **Add checklists to Notes (optional, needs the Mac helper):** download the shortcut, click **Add Shortcut**, then **Always Allow** on both questions. See [Checklists in Notes](#checklists-in-notes).
5. Ask Claude something like "What's on my calendar tomorrow?"

For MCP clients without OAuth, the dashboard's *Advanced* section creates a private connector URL (`/api/mcp/amcp_…`).

## Checklists in Notes

AppleScript can't make checklists, and when it changes a note, the checklists in it become bullets. Notes' own Shortcuts actions can make them, so the Mac helper (0.6.0+) uses a shortcut called **RezPoint Checklist** to add `- [ ] ` lines, to add text to notes that contain a list, to rename those notes, and to read which items are ticked.

- **Setup:** the dashboard offers `public/agent/RezPoint Checklist.shortcut` for download. Once the user has added it, the helper notices within seconds and tries it on a throwaway note, and macOS asks the user to allow looking notes up and adding to them. The helper reports how far that got to the dashboard (`checklists` in `agent_info`).
- **Without the shortcut:** new checklists are added as bullets, and adding `- [ ] ` lines to an existing note or renaming a note that contains a list is refused. The tool result says why.
- **Renaming (helper 0.6.1+):** a note's title is its first line, so that line has to change, and AppleScript can only write a whole note at once. Unless a note is only plain text, the helper first makes a copy with the new title, using the shortcut for checklists and headings. It changes the note itself only if the copy came out the same, ticks included, and then deletes the copy, which stays in Recently Deleted for a while.
- **Finding the note:** Shortcuts can't use AppleScript's note ids, so the shortcut looks for the title and creation time. It does nothing unless exactly one note matches.
- **Changing the shortcut:** edit `scripts/build-checklist-shortcut.mjs`, then run it with `--sign` on a Mac signed in to iCloud. People who already added it keep the old version until they add the new one, so the helper has to work with both.
- **Renewing the signature:** Apple's certificate in the signed file runs out on January 20, 2028. Sign the file again before then (each signature lasts about a year), or new users may not be able to add it.

## Authentication

`/api/mcp` is an OAuth 2.1 protected resource. Clients discover everything from the `401` response:

| Endpoint | Purpose |
| --- | --- |
| `/.well-known/oauth-protected-resource[/api/mcp]` | RFC 9728 protected resource metadata |
| `/.well-known/oauth-authorization-server` | RFC 8414 authorization server metadata (also served at `openid-configuration`) |
| `/oauth/register` | RFC 7591 dynamic client registration (public or confidential clients) |
| `/oauth/authorize` | Clerk sign-in (verified email required), then a consent screen. Authorization code with **PKCE S256 required** |
| `/oauth/token` | `authorization_code` and `refresh_token` grants. Refresh tokens rotate on every use |
| `/oauth/revoke` | RFC 7009 token revocation |

URL-based client IDs (Client ID Metadata Documents) are also supported. Redirect addresses must match a registered one exactly, except that loopback addresses may use any port (RFC 8252), which Claude Code relies on. Access tokens last 1 hour and refresh tokens 90 days. Users can disconnect apps from the dashboard.

## Deploying your own

1. **Supabase:** apply the migrations in `supabase/migrations/`, then register the server secret's hash:
   ```sql
   insert into private.settings (key, value)
   values ('server_secret_hash', encode(extensions.digest('<SERVER_SECRET>', 'sha256'), 'hex'));
   ```
2. **Vercel:** import this repo and set `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SERVER_SECRET`, `ENCRYPTION_KEY`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` (see `.env.example`). The Clerk keys can come from the Vercel Marketplace integration. Set `PUBLIC_URL` to the canonical origin (e.g. `https://mcp.rezpoint.xyz`). It becomes the OAuth issuer and connector URL, and production `*.vercel.app` page visits redirect to it.

### Security model

- Every table has RLS enabled and no policies. All access goes through `SECURITY DEFINER` RPCs that only `service_role` may execute (`anon` and `authenticated` have no EXECUTE grant). The Vercel app calls them with the Supabase secret key (`SUPABASE_SECRET_KEY`), which never leaves the server, so the publishable key can't call anything.
- The Mac helper never talks to Supabase: it polls `/api/agent/claim` and reports to `/api/agent/complete` with its agent token. Helpers installed before version 0.5.0 called Supabase directly and must re-run the install command from Settings.
- New database functions must `grant execute … to service_role` only.
- **Agent and MCP RPCs** require the caller's bearer token: the agent token (`amag_`), an OAuth access token (`amoa_`) or a private connector token (`amcp_`).
- **Auth and OAuth RPCs** also require `SERVER_SECRET`, which only the Vercel app holds, so they can't be called with the secret key alone.
- **Sign-in is handled by Clerk:** email verification, password reset and optional social or two-factor sign-in. After verifying the Clerk session, the server identifies the account to the database as `clerk:<userId>`. That form is only accepted by RPCs that also require `SERVER_SECRET`. Accounts are created on first sign-in, and only for a verified primary email.
- All tokens are 256-bit random values and only their SHA-256 hashes are stored.
- **iCloud credentials:** app-specific passwords are encrypted with AES-256-GCM by the Vercel app before storage, with `ENCRYPTION_KEY` held only in Vercel. An app-specific password can't sign in to the Apple ID or change the account, and the user can revoke it at account.apple.com. Connection attempts are limited to 10 per hour per IP.
- **Rate limits:** client registrations and iCloud connection attempts. Clerk rate-limits sign-in itself.
- **Browser protections:** state-changing requests check `Origin`, and pages send `frame-ancestors 'none'`.
- The consent screen shows the redirect host, because an app's display name is self-declared and could be spoofed.
- Destructive tools are annotated with `destructiveHint` so clients ask for confirmation.

## Data retention and deletion

- **Daily cleanup:** `private.daily_cleanup()` runs every day at 04:23 UTC through `pg_cron` (migration `20261202000000_retention_cleanup.sql`). It deletes activity after 30 days, finished commands after 7 days (lookups after 1 day), commands stuck in `claimed` after 7 days, revoked or expired OAuth tokens 30 days later, expired authorization codes, IP rate-limit rows after 1 day, monthly usage counts after 12 months and Stripe event ids after 90 days. Pending changes on Pro wait for the Mac, as the plan promises.
- **Account deletion:** *Settings → Delete account* in the account menu calls `POST /api/account/delete`, which runs `account_delete` (the user row cascades to the account, commands, OAuth codes and tokens, activity and usage) and then deletes the Clerk user. The Mac helper's details (`agent_info`) are part of the account row, so they're kept until then. An active Pro subscription has to be cancelled in the billing portal first. Turn off Clerk's own *Delete account* option in the Clerk dashboard so deletions always go through this route.
- The privacy policy (`app/privacy/page.tsx`) lists the same periods. Change both together.

## Limitations

- The Mac helper only runs commands while the Mac is on, awake and logged in.
- Calendar changes to a recurring event apply to the whole series. Recurring events are expanded when listed through iCloud, but not through the Mac helper.
- Reminders and Notes need a Mac that is on and signed in to the user's iCloud.
- Replacing a note's body rewrites it as simple formatting (headings, bullets, paragraphs). Use `append` to keep rich content and attachments. Locked notes can't be read or edited.
- Without the RezPoint Checklist shortcut, adding text to a note turns the checklists in it into bullets.
- Notes with a table or attachments can't be renamed, because writing them again would lose those. Change the first line in Notes instead.

## Development

```bash
npm install
cp .env.example .env.local   # fill in values
npm run dev                   # http://localhost:3000
npm run typecheck
```
