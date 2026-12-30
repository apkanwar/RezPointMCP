# Claude connector directory submission

Answers to paste into the form at https://claude.ai/directory/manage (**Submit new → MCP connector**). It needs a paid Claude plan; on Team or Enterprise, an owner submits. Requirements were checked on December 27, 2026 against [Submission](https://claude.com/docs/connectors/building/submission) and [Review criteria](https://claude.com/docs/connectors/building/review-criteria).

## Rejection of December 27, 2026

The automatic review objected to users typing "their password for another company's service" on our page. It allows "an API key that the user creates for your product", entered on a settings page, if the listing says we receive it.

**Appeal before editing the listing.** There is one appeal, and editing the listing first gives it up.

Appeal text (deploy the dashboard change first, because the text describes it):

> We don't collect users' Apple Account passwords. Our settings page takes an app-specific password: a separate key that the user creates for RezPoint at account.apple.com. Apple documents these for signing in to apps made by other developers, and names them for iCloud Calendar and Contacts in apps that don't support its authorization flow: https://support.apple.com/en-us/102654 and https://support.apple.com/en-us/121539. We believe this is the "API key that the user creates for your product, taken on your settings page" that your note allows.
>
> The key can't sign in to the user's Apple Account website or change the account, and the user can revoke it there at any time. It isn't limited to calendars and contacts, so we say plainly that we receive it, use it only for iCloud Calendar and Contacts, and store it encrypted. It never passes through Claude.
>
> Since the review, we made this stricter. The page now refuses anything that isn't in Apple's app-specific format, before it leaves the browser and again on our server, so a main Apple Account password isn't accepted. The page and our documentation (https://mcp.rezpoint.xyz/docs) also say that RezPoint receives the key.
>
> Apple has an authorization flow for some apps, but we found no public way for developers to register for it. We'll move to it if Apple makes it available to us. We have no separate agreement with Apple, as we said in the submission.
>
> If this is still not allowed, please tell us whether a version without the iCloud connection, where everything runs through our helper on the user's own Mac, would be.

If the appeal fails, remove the iCloud connection from the listed connector and submit again. Calendar, Reminders and Notes would run through the Mac helper. Contacts and invitations would need new Mac helper support or have to go.

## Before submitting

- [ ] Deploy this branch to production. The form reads the tools from the live server, and `/docs` has to be public.
- [ ] Run every tool once from Claude, as a custom connector. The form asks you to confirm this.
- [ ] Decide how to answer the API ownership question (see [Data handling](#data-handling)).

## Connection

- **Server URL:** `https://mcp.rezpoint.xyz/api/mcp`

## Listing

- **Name:** RezPoint MCP
- **One-liner:** Manage Apple Calendar, Reminders, Notes and Contacts by asking Claude.
- **Category:** Productivity
- **Documentation:** https://mcp.rezpoint.xyz/docs
- **Privacy policy:** https://mcp.rezpoint.xyz/privacy
- **Support contact:** the address in `lib/legal.ts`
- **Icon:** the robot. Use `app/icon.png` (512 × 512), the larger version of `/mcp-icon.png`. Check the preview: if the form fills in the RezPoint logo from rezpoint.xyz, replace it.
- **URL slug:** `rezpoint-mcp`. It can't be changed after publishing.

**Description:**

> RezPoint MCP connects Claude to your Apple Calendar, Contacts, Reminders and Notes.
>
> With iCloud connected, Claude can check your schedule, find free time, add or move events, set up repeating events, invite people, and look up or add contacts. This works from any device you use Claude on.
>
> With the free Mac helper installed, Claude can also create and complete reminders, and search, write and organize notes. If your Mac is offline, changes wait and run when it's back.
>
> You need a RezPoint MCP account. Calendar and Contacts need an app-specific password, a separate key you create for RezPoint at account.apple.com and can revoke anytime. You enter it on the RezPoint dashboard. RezPoint receives it, stores it encrypted, and uses it only for your iCloud Calendar and Contacts. RezPoint never asks for your Apple Account password. Reminders and Notes need a Mac. The Free plan includes 200 changes a month and unlimited lookups.
>
> RezPoint MCP is made by RezPoint Inc. and isn't affiliated with Apple.

## Use cases

- "What's on my calendar tomorrow, and when am I free for an hour?"
- "Invite Sam to lunch on Friday at noon."
- "Remind me to pay rent on the 1st of every month."
- "Find my packing list in Notes and add sunscreen."

**Needed before connecting:** a free RezPoint MCP account. For Calendar and Contacts, an Apple Account with iCloud and an app-specific password. For Reminders and Notes, a Mac with the RezPoint Mac helper.

**Reads or writes:** both.

## Company

- **Company:** RezPoint Inc.
- **Website:** https://www.rezpoint.xyz
- **Primary contact:** whoever should get review emails

## Authentication

- **Requirement:** always required
- **Method:** OAuth 2.0 with dynamic client registration (client ID metadata documents also work). PKCE S256.
- **Anthropic-held client ID and secret:** none

## Data handling

- **API ownership:** the MCP server, the accounts and the Mac helper are RezPoint's own. Calendar and Contacts use Apple's iCloud servers over the open CalDAV and CardDAV standards, with an app-specific password the user creates. **That makes Apple a third party, so don't answer that every API is your own.** If there's a text field, use: "Our own server. It reaches the user's iCloud Calendar and Contacts over CalDAV and CardDAV with an app-specific password that the user creates and can revoke. We have no separate agreement with Apple."
- **Personal health data:** the connector isn't designed for it, though a user's own notes or events could mention health.
- **Sponsored content:** none

## Test account

The policy asks for a test account with sample data. Don't put credentials in the form; send them only if a reviewer asks. Prepare:

- a RezPoint account on Pro, so undo works
- a separate Apple Account with sample events and contacts, connected with an app-specific password
- a Mac that stays awake and online, with the helper installed, and sample reminders and notes

## Known review risks

- **Apple as a third party.** The review criteria say a server must call APIs you own or legitimately proxy. This is the most likely objection.
- **Apple credentials.** Users give RezPoint an app-specific password on the dashboard. It never passes through Claude and is stored encrypted.
- **Plan messages.** Some tool results mention Pro. If a reviewer sees this as promotion, shorten `PRO_QUEUE_NOTE` and the plan text in `lib/tools.ts`.
