# Apple MCP Connector

A remote [Model Context Protocol](https://modelcontextprotocol.io) server that lets Claude (or any MCP client) read and update **Apple Calendar**, **Reminders** and **Notes** from a plain-language prompt, for example:

> "Move my dentist appointment to Thursday at 4, remind me the day before to confirm, and add a note with the questions I want to ask."

## How it works

Apple has no web API for Notes or Reminders. This project uses a small agent on your Mac that runs each request locally through AppleScript (JavaScript for Automation):

```
Claude ──MCP──▶ Vercel (Next.js, /api/mcp/<token>) ──▶ Supabase (command queue)
                                                              ▲
                              Mac agent (launchd + osascript) ─┘ polls, runs, reports result
```

1. Claude calls a tool such as `calendar_create_event` on the Vercel-hosted MCP server.
2. The server queues the command in Supabase and waits up to ~45s for the result.
3. The agent on your Mac claims the command, runs it against Calendar, Reminders or Notes, and writes the result back.
4. The server returns the result to Claude. If the Mac is asleep, the command stays queued for 10 minutes, and Claude can check on it with `check_command`.

Your calendar, reminder and note data stays on your Mac. The queue holds only the parameters and results of each command, and they are deleted after 7 days.

## Tools

| App | Tools |
| --- | --- |
| Status | `apple_status` (is the Mac online, and its time zone and local time), `check_command` |
| Calendar | `calendar_list_calendars`, `calendar_list_events`, `calendar_create_event`, `calendar_update_event`, `calendar_delete_event` |
| Reminders | `reminders_list_lists`, `reminders_list`, `reminders_create`, `reminders_update` (including complete or move), `reminders_delete` |
| Notes | `notes_list_folders`, `notes_search`, `notes_get`, `notes_create`, `notes_update` (replace, append or move), `notes_delete` |

## Setup (for users)

Open the site and follow **/setup**. In short:

1. **Create an account** (email and password) at `/signup`.
2. **Install the Mac helper:** on your dashboard click **Get install command**, paste it into Terminal, and click **OK** when macOS asks whether *osascript* may control Calendar, Reminders and Notes. The dashboard shows *Mac connected* once it's running.
3. **Add the connector in Claude:** *Settings → Connectors → Add custom connector*, URL `https://<app>/api/mcp`. Claude opens a sign-in window. Sign in and click **Allow**.
4. Ask Claude something like "What's on my calendar tomorrow?"

For MCP clients without OAuth, the dashboard's *Advanced* section creates a private connector URL (`/api/mcp/amcp_…`).

## Authentication

`/api/mcp` is an OAuth 2.1 protected resource. Clients discover everything from the `401` response:

| Endpoint | Purpose |
| --- | --- |
| `/.well-known/oauth-protected-resource[/api/mcp]` | RFC 9728 protected resource metadata |
| `/.well-known/oauth-authorization-server` | RFC 8414 authorization server metadata (also served at `openid-configuration`) |
| `/oauth/register` | RFC 7591 dynamic client registration (public or confidential clients) |
| `/oauth/authorize` | Sign in or sign up, then a consent screen. Authorization code with **PKCE S256 required** |
| `/oauth/token` | `authorization_code` and `refresh_token` grants. Refresh tokens rotate on every use |
| `/oauth/revoke` | RFC 7009 token revocation |

URL-based client IDs (Client ID Metadata Documents) are also supported. Access tokens last 1 hour and refresh tokens 90 days. Users can disconnect apps from the dashboard.

## Deploying your own

1. **Supabase:** apply the migrations in `supabase/migrations/`, then register the server secret's hash:
   ```sql
   insert into private.settings (key, value)
   values ('server_secret_hash', encode(extensions.digest('<SERVER_SECRET>', 'sha256'), 'hex'));
   ```
2. **Vercel:** import this repo and set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `SERVER_SECRET` (see `.env.example`). Set `PUBLIC_URL` too if the app sits behind a proxy that rewrites the host.

### Security model

- Every table has RLS enabled and no policies, so the publishable key alone can't read anything. All access goes through `SECURITY DEFINER` RPCs.
- **Agent and MCP RPCs** require the caller's bearer token: the agent token (`amag_`), an OAuth access token (`amoa_`) or a private connector token (`amcp_`).
- **Auth and OAuth RPCs** also require `SERVER_SECRET`, which only the Vercel app holds, so they can't be called directly with the public key.
- All tokens are 256-bit random values and only their SHA-256 hashes are stored. Passwords are hashed with bcrypt.
- **Rate limits:** sign-ups (5 per hour per IP), logins (30 per 15 minutes per IP, plus a 15-minute lockout after 10 failed attempts on one account) and client registrations.
- **Browser protections:** session cookies are `HttpOnly` and `SameSite=Lax`, state-changing requests check `Origin`, and pages send `frame-ancestors 'none'`.
- The consent screen shows the redirect host, because an app's display name is self-declared and could be spoofed.
- Destructive tools are annotated with `destructiveHint` so clients ask for confirmation.

## Limitations

- The Mac must be on, awake and logged in for commands to run.
- `calendar_list_events` returns recurring events by their original occurrence only. It does not expand the series.
- Replacing a note's body rewrites it as simple formatting (headings, bullets, paragraphs). Use `append` to keep rich content and attachments. Locked notes can't be read or edited.

## Development

```bash
npm install
cp .env.example .env.local   # fill in values
npm run dev                   # http://localhost:3000
npm run typecheck
```
