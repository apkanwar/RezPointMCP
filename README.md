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

## Setup

### 1. Create a connector

Open the deployed site, enter the admin secret, and click **Create connector**. You get:

- a **connector URL** (`https://<app>/api/mcp/amcp_…`)
- a **Mac install command**

Both contain secrets. Anyone who has them can read and change your Apple data.

You can also create one from the command line:

```bash
curl -X POST https://<app>/api/accounts \
  -H 'content-type: application/json' \
  -d '{"admin_secret":"…","label":"My Mac"}'
```

### 2. Install the Mac agent

Run the install command in Terminal on your Mac:

```bash
curl -fsSL https://<app>/agent/install.sh | bash -s -- https://<app> amag_…
```

This installs `~/Library/Application Support/AppleMCP/apple-agent.js` and a LaunchAgent (`com.applemcp.agent`) that starts at login. macOS will ask whether **osascript** may control Calendar, Reminders and Notes. Click **OK** on each prompt. If you miss one, turn it on in *System Settings → Privacy & Security → Automation*.

- Logs: `tail -f ~/Library/Application\ Support/AppleMCP/agent.log`
- Uninstall: `curl -fsSL https://<app>/agent/uninstall.sh | bash`

### 3. Add it to Claude

Go to *Settings → Connectors → Add custom connector* and paste the connector URL. Clients that support custom headers can use `https://<app>/api/mcp` with `Authorization: Bearer amcp_…` instead.

## Deploying your own

1. **Supabase:** apply the migrations in `supabase/migrations/`, then set the admin secret:
   ```sql
   insert into private.settings (key, value)
   values ('admin_secret_hash', encode(extensions.digest('<your secret>', 'sha256'), 'hex'));
   ```
2. **Vercel:** import this repo and set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` (see `.env.example`).

### Security model

- The tables have RLS enabled and no policies. All access goes through `SECURITY DEFINER` RPCs that require a token, so the publishable key alone can't read anything.
- Tokens are random 192-bit values. Only their SHA-256 hashes are stored.
- Each account has two tokens. The **connector token** (`amcp_`) can queue commands and read their results. The **agent token** (`amag_`) can claim and complete commands. Neither can read another account's data.
- Destructive tools are annotated with `destructiveHint` so clients ask for confirmation.

## Limitations

- The Mac must be on, awake and logged in for commands to run.
- `calendar_list_events` returns recurring events by their original occurrence only. It does not expand the series.
- Replacing a note's body rewrites it as simple formatting (headings, bullets, paragraphs). Use `append` to keep rich content and attachments. Locked notes can't be read or edited.

## Development

```bash
npm install
cp .env.example .env.local   # fill in values
npm run dev                   # MCP endpoint at http://localhost:3000/api/mcp/<token>
npm run typecheck
```
