# RezPoint MCP: release readiness audit

Checklist: *Catch All Mary's* (legal, privacy, security, accessibility and release readiness), with *Website Design Guidelines* and *Advanced Design Techniques* for the visual work.

> This is an engineering audit, not legal advice and not a certification of compliance. Items marked **LEGAL REVIEW** need a qualified professional.

## Product context

| | |
|---|---|
| Product | RezPoint MCP: a remote MCP server (connector) that lets Claude read and change a user's Apple Calendar, Contacts, Reminders and Notes. Website and dashboard at mcp.rezpoint.xyz. |
| Operator | RezPoint Inc., Ontario, Canada |
| Business model | B2C subscription: Free (200 changes a month) and Pro (US$4.99/month or US$49/year) through Stripe |
| Platforms | Web (Next.js on Vercel) plus an optional macOS helper (launchd + osascript) |
| Audience | Adults who use Claude and Apple's apps. Age floor set to 18 |
| Markets assessed | Canada (federal PIPEDA, CASL, Ontario consumer law), with notes for the EU/UK and the US. Not targeted elsewhere |
| Main data | Account email; Apple ID email and encrypted app-specific password; Mac details; queued Mac helper requests and results; a 30-day change log with undo copies; OAuth tokens (hashed); Stripe IDs; IP addresses for rate limiting |
| Providers | Vercel (US), Supabase (AWS us-east-1), Clerk (US), Stripe, Apple iCloud; tool results go to Anthropic (Claude) or the MCP app the user connects |
| Review date | December 2, 2026, branch `claude/relaxed-lamport-8dgaym` |
| Tools | Playwright (Chromium), axe-core 4.10.2, `npm audit`, `tsc`, `next build`, Supabase read-only queries; for NA-7, the MCP client SDK against a Vercel preview |

## Findings summary

| Status | Count |
|---|---:|
| PASS | 42 |
| NEEDS ATTENTION | 6 |
| N/A | 6 |
| LEGAL REVIEW | 9 |
| NOT VERIFIED | 6 |

Rows marked "PASS / LEGAL REVIEW" are counted as PASS here and listed again under LEGAL REVIEW below.

## What changed in this branch

- **Design:** the original design is kept, by the owner's choice. A redesign was tried first, then reverted.
  - The same fonts, Montserrat and Rubik, are now self-hosted with `next/font`, so pages no longer contact Google Fonts.
  - The original colours mean some contrast findings remain (NA-9).
- **Disclosures:**
  - The consent screen now lists Contacts and says the connecting app receives results.
  - The Pro modal, landing page and Stripe checkout state USD, automatic renewal and cancellation.
- **Policies:** privacy policy and terms rewritten to match the code and to name the operator and governing law.
- **Account deletion:** self-serve, via *Settings → Delete account*, `POST /api/account/delete` and the `account_delete` RPC.
- **Retention:** a daily `pg_cron` cleanup makes the published retention periods true.
- **Legacy auth:** the password hash and lockout columns, the `sessions` table and `new_session` are dropped. Production had no bcrypt hashes left; both users had the `!clerk` placeholder.
- **Stripe.js** loads only when checkout opens (`@stripe/stripe-js/pure`).
- **Dependencies:** `next` 16.4.5, `@modelcontextprotocol/server` 2.3.0 and `zod` 4.6.6 clear every production `npm audit` advisory (NA-7).
- **Accessibility (no visual change):**
  - Complete ARIA tabs (roving tabindex; arrows, Home and End) inside a nav landmark.
  - A polite live region for polled connection status.
  - A skip link that only appears on keyboard focus.
  - One h1 per page, styled at the old size, and hidden section headings for a valid heading order.
  - Screen-reader text for the Pro star and tab counts.
  - Underlines on the links added inside the disclosures.

## Checklist results

### Stage 1: applicability

| Item | Status | Evidence |
|---|---|---|
| Operator, markets, audience identified | PASS | See Product context; operator confirmed by owner |
| Regulated or high-impact sector | N/A | Productivity tool; no finance, health, employment or similar decisions |
| Data and feature inventory | PASS | See the privacy policy sections "What we collect" and "What passes through RezPoint"; checked against `lib/tools.ts`, `lib/icloud.ts` and the migrations |
| Retention decided before schema | PASS | Retention table in `app/privacy/page.tsx`, implemented by `private.daily_cleanup()` |
| PIA / DPIA | LEGAL REVIEW | Third parties' contact details and note text pass through. A short PIA is prudent before marketing outside Canada |

### Stage 2A: policies and disclosures

| Item | Status | Evidence |
|---|---|---|
| Privacy policy accurate to the product | PASS* | `app/privacy/page.tsx`. \*Depends on the retention migration being applied (see NA-1) |
| Terms of service | PASS / LEGAL REVIEW | `app/terms/page.tsx`: operator, 18+, auto-renewal, cancellation, refunds, Ontario law, consumer-rights carve-out. Enforceability needs review |
| Refund and cancellation | PASS | Terms `#billing`; Stripe portal |
| Cookie / tracking notice | PASS | Privacy policy "Cookies": only Clerk session cookies, Stripe checkout cookies and one localStorage key. No banner, since nothing non-essential is used |
| Business identification | NEEDS ATTENTION | "© RezPoint Inc." in the footer; operator, jurisdiction and contact email in the Privacy Policy and Terms. Postal address and phone are not shown (NA-2) |
| Pricing disclosures | PASS | Landing plan cards show US$ prices; renewal and cancellation terms in the Pro modal `modal-terms` (shown before checkout), Stripe `custom_text[submit][message]` and Terms §billing. The landing-page disclosure paragraph was removed at the owner's request |
| Tax obligations | LEGAL REVIEW | Stripe Tax isn't enabled; GST/HST registration and foreign digital-services tax are not assessed (LR-2) |
| AI / product disclaimer | PASS | The consent screen and privacy policy say results go to Claude; Terms "Changes made on your behalf" |
| Policies reachable | PASS | Privacy Policy and Terms of Service in the footer on every page; Terms also linked from the Pro modal and the Privacy Policy |

### Stage 2B: privacy and data protection

| Item | Status | Evidence |
|---|---|---|
| Data minimisation | PASS | Lookup results are now kept 1 day (they were 7); contacts lookups are not stored |
| Consent records | LEGAL REVIEW | Terms acceptance is implied at sign-up; there is no checkbox or record (LR-3) |
| Withdrawal | PASS | Disconnect iCloud and apps, cancel queued changes, uninstall the helper |
| Third-party SDK audit | PASS | Clerk, Stripe.js (now only at checkout), Vercel Analytics and Speed Insights (cookieless). Google Fonts removed |
| Vendor agreements (DPAs) | NOT VERIFIED | Vercel, Supabase, Clerk and Stripe DPAs not checked (NV-1) |
| Cross-border | PASS | "Where it's stored" section; Supabase region confirmed as us-east-1 |
| Retention | PASS | `retention_cleanup` applied to production on December 2, 2026. The `rezpoint-daily-cleanup` cron job runs at 04:23 UTC; a manual first run returned without error (NA-1) |
| Access / correction | PASS | Email process with a 30-day reply; email changed in Clerk, time zone on the dashboard |
| Deletion | PASS | Settings → Delete account; `account_delete` applied to production. Clerk's own delete section is hidden (NA-3) |
| Deletion propagation | PASS | The user row cascades to accounts, commands, codes, tokens, activity and usage. Stripe keeps billing records (disclosed); backups roll off (disclosed) |
| Privacy contact | LEGAL REVIEW | Contact email is published; PIPEDA requires a designated accountable individual (LR-4) |
| Breach response | NEEDS ATTENTION | Policy commits to PIPEDA notification; no written runbook or breach log yet (NA-4) |

### Stage 2C: age

| Item | Status | Evidence |
|---|---|---|
| Age eligibility | PASS / LEGAL REVIEW | 18+ in the Terms and privacy policy; no age gate (LR-5) |
| Children's data | N/A | Not directed at children |

### Stage 2D: payments

| Item | Status | Evidence |
|---|---|---|
| No hidden fees; transparent price | PASS | USD shown everywhere; renewal amount in the modal and checkout |
| Subscription terms before purchase | PASS | Modal, pricing table, Stripe custom text |
| Cancellation as easy as signup | PASS | Billing portal linked from the account menu |
| No dark patterns / fake reviews / scarcity | PASS | No testimonials, counts or timers. The yearly "N months free" is now calculated from the prices |
| Unsupported claims | PASS | The "Free to use · works wherever you use Claude" pill was removed (NA-10, fixed). Plan cards label Reminders and Notes as Mac |
| Payment handling | PASS | Stripe-hosted checkout; no card data stored |
| EU/UK withdrawal right | LEGAL REVIEW | Only if those markets are targeted (LR-6) |

### Stage 2E–G

| Item | Status | Evidence |
|---|---|---|
| Marketing email / CASL | N/A | The app sends no email; Clerk sends sign-in emails only |
| App store requirements | N/A | Web only; the Mac helper isn't distributed through a store |
| User-generated content | N/A | No community features |

### Stage 2H: AI

| Item | Status | Evidence |
|---|---|---|
| Disclose AI data flow | PASS | Consent screen line; privacy policy "Who receives it" |
| Provider training and retention terms | N/A | RezPoint trains no models; Claude's handling is under the user's own Anthropic account |
| Avoid sending secrets to AI | PASS | Undo snapshots and credentials are never returned to the client (`lib/icloud.ts`) |
| Destructive actions need confirmation | PASS | `destructiveHint` on delete tools (existing) |

### Stage 2I: intellectual property

| Item | Status | Evidence |
|---|---|---|
| Fonts licensed | PASS | Montserrat and Rubik, SIL Open Font License (self-hosted) |
| Icons | LEGAL REVIEW | `components/app-icons.tsx` draws original icons in the style of Apple's apps (LR-7) |
| Trademark notice | PASS | Terms disclaim affiliation with Apple and Anthropic |
| Dependency licences | NOT VERIFIED | No licence scan run (NV-2) |

### Stage 2J: accessibility (target WCAG 2.2 AA)

| Item | Status | Evidence |
|---|---|---|
| Automated checks | NEEDS ATTENTION | axe-core (WCAG 2.0, 2.1 and 2.2 A/AA plus best practice) at 1440px and 390px on `/`, `/privacy`, `/terms`, dashboard Setup and consent. The only remaining rule is `color-contrast`, from the original palette (NA-9) |
| Contrast | NEEDS ATTENTION | Original #0099ff text and buttons (about 2.8–3:1) and muted #7a8aab text (about 3.3:1) are below AA; owner's design choice (NA-9) |
| Keyboard | PASS | Scripted: tabs (arrows, Home, End, single tab stop), skip link first, Pro modal (named, arrow keys, Escape) |
| Focus visible | PASS | Browser default outlines on links and buttons; inputs show the original focus ring (faint; see NA-9) |
| Live regions | PASS | Polled status, upgrade notice and time-zone error announce |
| Reflow and zoom | PASS | No horizontal scroll at 320px on all tested pages |
| Reduced motion | PASS | The original `prefers-reduced-motion` guard turns off the entrance animations and the pulsing dot |
| Screen reader testing | NOT VERIFIED | VoiceOver or NVDA not run here (NV-3) |
| Clerk widgets | NOT VERIFIED | Clerk's sign-in card can't run without real keys here |

### Stage 2K: security

| Item | Status | Evidence |
|---|---|---|
| HTTPS, token hashing, encryption at rest | PASS | Existing: AES-256-GCM, SHA-256 token hashes, RLS with no policies |
| Server-side authorisation | PASS | Server-secret gated RPCs; new `account_delete` follows the same pattern |
| CSRF / Origin checks | PASS | `withSession` checks the same origin (covers the new delete route) |
| Secrets not in client | PASS | Only the Clerk publishable key is public. The server calls Supabase with the secret key; the Mac helper no longer receives any Supabase key |
| Database function grants | PASS | All 41 Supabase advisor lints (`anon_security_definer_function_executable`) fixed: `anon`/`authenticated` lose EXECUTE on every public function (`20261203000000_revoke_anon_rpc.sql`); the Mac helper uses `/api/agent/claim` and `/api/agent/complete` |
| Security headers | NEEDS ATTENTION | X-Frame-Options, frame-ancestors, nosniff and Referrer-Policy are set; no full CSP; HSTS not confirmed on the live domain (NA-5) |
| Rate limits | NEEDS ATTENTION | No limits on `/oauth/token`, `/api/mcp` or account APIs (NA-6, pre-existing) |
| Vulnerable dependencies | PASS | `npm audit --omit=dev`: 0 vulnerabilities after upgrading `next`, the MCP server SDK and `zod`; it was 1 critical and 4 high (NA-7, fixed) |
| SSRF (client metadata fetch) | NEEDS ATTENTION | `lib/oauth.ts` reads the whole body before its 64 KB check (NA-8, low, pre-existing) |
| Backups and restore test | NOT VERIFIED | Supabase backup plan and a restore test are not confirmed (NV-4) |
| Incident monitoring | NOT VERIFIED | No alerting configured in the repo (NV-5) |

## Detailed findings (not PASS)

**NA-1. Retention and deletion migrations**
- **Status:** PASS (applied December 2, 2026; was NEEDS ATTENTION).
- **Evidence:** both migrations are applied to Supabase project `uzsheoxxynkdfsujiezf` as `retention_cleanup` and `account_delete_and_password_purge`.
  - `cron.job` has `rezpoint-daily-cleanup`, running `23 4 * * *`.
  - A first run of `private.daily_cleanup()` removed 94 OAuth tokens that had been revoked or expired for more than 30 days, 1 expired authorization code and 1 stale rate-limit row.
  - `public.users` now has only `id`, `email` and `created_at`. `public.sessions` and `private.new_session` are gone, and `public.account_delete` exists. Both existing users and accounts are intact.
  - Before replacing it, the live `account_for_clerk` was checked: it matched the repository version apart from the password column.

**NA-2. Business address and phone not shown**
- **Status:** NEEDS ATTENTION / LEGAL REVIEW
- **Priority:** High.
- **Applicability:** Ontario's consumer-protection rules for internet agreements require the supplier's business address and telephone number among the pre-contract disclosures.
- **Action:** add a business address and phone (or confirm an exemption) to the footer or Terms.
- **Reference:** Ontario *Consumer Protection Act, 2002* and O. Reg. 17/05 (or their current successors).

**NA-3. Clerk's built-in "Delete account" bypasses cleanup**
- **Status:** PASS (mitigated in code).
- **Issue:** if Clerk's own option is on, a user could delete their sign-in while their data, tokens and subscription remain.
- **Fix:** `app/layout.tsx` hides Clerk's deletion section in the account window (`appearance.elements.profileSection__danger`, a Clerk `ProfileSectionId`). Users delete through *Settings → Delete account*, which removes their data and checks billing.
- **Recommended:** also switch off self-service deletion in the Clerk dashboard, so Clerk's API refuses it too. The dashboard isn't reachable from this environment.

**NA-4. No breach response runbook or breach log**
- **Status:** NEEDS ATTENTION
- **Priority:** Medium.
- **Applicability:** PIPEDA requires a record of every breach of security safeguards and notification when there's a real risk of significant harm.
- **Action:** keep a one-page runbook and a breach register, and name an owner.

**NA-5. No full Content-Security-Policy; HSTS unconfirmed**
- **Status:** NEEDS ATTENTION
- **Priority:** Medium.
- **Action:** add `Strict-Transport-Security` and a CSP allowing Clerk, Stripe and Vercel scripts in `next.config.ts`, after testing on a preview.

**NA-6. Missing rate limits on token and MCP endpoints**
- **Status:** NEEDS ATTENTION
- **Priority:** Medium (pre-existing).
- **Action:** apply `check_rate_limit` per IP and token on `/oauth/token`, `/oauth/revoke` and `/api/mcp`.

**NA-7. Known-vulnerable dependencies**
- **Status:** PASS (fixed in this branch, cherry-picked from `claude/awesome-galileo-7lp29y`; was NEEDS ATTENTION).
- **Priority:** High (pre-existing).
- **Evidence before:** `npm audit --omit=dev` found 1 critical and 4 high.
- **Fix:** upgraded each package to the smallest version that clears its advisories.

  | Package | Before → after | Severity | Advisories |
  |---|---|---|---|
  | `@modelcontextprotocol/server` (and `core`) | 2.1.0 → 2.3.0 | high | GHSA-jm63-cq47-j5jp: shared server or transport instances delivered one HTTP client's messages to another. GHSA-46jr-4wx8-v453: one request within the default size limit could exhaust memory during validation. GHSA-rvq5-wwqv-78pq: the SDK's bearer auth accepted tokens issued for another service |
  | `next` | 16.3.6 → 16.4.5 | critical | 16 advisories, including SSG/ISR cache poisoning (GHSA-4jqv-mc3x-m676, GHSA-mcj8-r9mp-w47p), `use cache` draft-mode and cross-user cache leaks (GHSA-3w37-wq28-93x7, GHSA-rhh4-g77r-r9qj), and image-optimizer SSRF and RCE (GHSA-cjq9-62q9-8jv4, GHSA-2464-fhr4-w9xw). 16.3.8 is not enough, because several ranges run to 16.4.4 |
  | `zod` | 4.6.5 → 4.6.6 | high | GHSA-mrhx-c7xc-m3w5: memory exhaustion while validating oversized constrained collections |
  | `sharp` (via `next`) | 0.35.4 → 0.35.6 | high | GHSA-wq5f-xc86-pv6w: vulnerability in the bundled librsvg |
  | `source-map-js` (via `postcss`) | 1.2.1 → 1.3.0 | high | GHSA-68fv-2mgg-jv7q: event-loop denial of service |

  `mcp-handler` stays at 2.2.0: it has no advisory, and its peer range covers SDK 2.3.0. Node stays 24.x.
- **Server isolation review:** each MCP request gets its own server and transport.
  - `handleMcp` (`lib/handler.ts`) builds a new `mcp-handler` for every HTTP request, bound to that request's token and account.
  - `mcp-handler` gives the SDK a factory that creates a new `McpServer` and registers the tools on every call (`legacy: "stateless"`).
  - The SDK serves each exchange on a new per-request transport.
  - Nothing in `lib/` keeps a server, transport or per-user state at module level. The module-level maps in `lib/tz.ts`, `lib/icloud.ts` and `lib/vtimezone.ts` cache only time-zone data.
  - SDK 2.3.0 also throws if a server or a stateless transport is reused, so a future regression would fail with a 500 instead of leaking data.
  - GHSA-rvq5 didn't apply in practice: tokens are checked by the `mcp_context` RPC, not by the SDK's bearer auth.
- **Verification (December 2, 2026):**
  - `npm audit --omit=dev` and `npm audit`: **0 vulnerabilities**.
  - `npm run typecheck`, `npm run build` (Node 24) and the Vercel preview build pass.
  - Local: a handler built the same way as `handleMcp`, for two stub accounts, answered initialize, tools/list and 40 concurrent `apple_status` calls. Every call returned its own account's time zone.
  - Preview, using two temporary accounts in production Supabase (Toronto and Tokyo, no iCloud or Mac; deleted afterwards):
    - An unauthenticated POST got a 401 with the `resource_metadata` challenge.
    - On both `/api/mcp` (Bearer) and `/api/mcp/<token>`, initialize, `notifications/initialized` (202), tools/list (27 tools), `apple_status` and `queue_list` all succeeded.
    - The official MCP client SDK 2.3.0 connected on both the 2025 protocol (`2025-11-25`) and `2026-07-28`.
    - Interleaved concurrent calls across both accounts (40 raw, plus 30 per protocol through the client SDK) never returned the other account's data.
    - Runtime logs were all info level, all HTTP 200.

**NA-8. Client-metadata fetch reads the full body before the size check**
- **Status:** NEEDS ATTENTION
- **Priority:** Low (pre-existing).
- **Action:** stream with a byte cap in `lib/oauth.ts`.

**NA-9. Colour contrast below WCAG AA (owner's design choice)**
- **Status:** NEEDS ATTENTION
- **Priority:** Medium.
- **Evidence:**
  - axe `color-contrast` on every page, mostly the #0099ff brand blue.
  - White on #0099ff primary buttons is 3.0:1.
  - #0099ff links on #f5f8ff are 2.8:1.
  - Muted #7a8aab text is about 3.3:1.
  - The input focus ring is faint.
- **Context:** a redesign that fixed these was declined in favour of the original look.
- **Action (if reconsidered):** a slightly deeper blue for text and button backgrounds only (for example #0077cc), and a darker muted grey (#5b6a87). The brand mark can keep #0099ff.

**NA-10. Hero pill: "works wherever you use Claude"**
- **Status:** FIXED (pill removed at the owner's request)
- **Priority:** Low.
- **Issue:** Calendar and Contacts work wherever Claude does, but Reminders and Notes also need the Mac helper. The pulsing green dot beside it reads as a live status.
- **Action (optional):** reword to "Calendar works wherever you use Claude", or drop the dot.

**LR-1. PIA:** consider a short privacy impact assessment, since third parties' contact details and note text pass through.

**LR-2. Sales tax / GST/HST:** Stripe Tax is not enabled. Confirm registration status and whether to collect tax on consumer digital services in Canada and abroad.

**LR-3. Terms acceptance:** consider Clerk's legal-consent checkbox at sign-up and Stripe `consent_collection[terms_of_service]`, which needs the Terms URL set in Stripe, for a record of acceptance.

**LR-4. Accountable individual:** PIPEDA requires designating someone accountable for privacy. Name a role or title on the policy if needed.

**LR-5. Age:** the 18+ floor is set to match Claude's consumer terms. Confirm, and decide whether an age attestation at sign-up is wanted.

**LR-6. EU/UK withdrawal rights:** only applies if those markets are targeted. If they are, add the 14-day withdrawal right or a compliant waiver at checkout.

**LR-7. App icons:** the original Calendar, Reminders, Notes and Contacts icons imitate Apple's style. Low risk, but consider generic glyphs.

**LR-8. Cookie consent outside Canada:** essential-only use needs no banner in Canada. If you target the EU, confirm Vercel Web Analytics' cookieless measurement needs no consent.

**LR-9. Terms enforceability:** review the limitation of liability and governing-law clauses for consumers in other provinces and countries.

**Not verified:**
- **NV-1:** Vendor data processing agreements.
- **NV-2:** Dependency licence scan.
- **NV-3:** Screen-reader pass (VoiceOver on macOS and iOS).
- **NV-4:** Supabase backups and a restore test.
- **NV-5:** Monitoring and alerting.
- **NV-6:** Clerk's sign-in card and account window, including the new Settings → Delete account section, need a check on a preview deployment with real keys.

## Scope and limitations

- Screens were tested on a local production build with placeholder keys. Clerk, Stripe and live data couldn't load, so the signed-in dashboard, Pro modal, consent and Settings screens were rendered with sample data through a temporary route that is not committed.
- The design revert was compared against screenshots of the original build; apart from the legal additions they match.
- The live site wasn't reachable from the test environment.
- Database changes were reviewed but not applied.
- Nothing here certifies legal compliance, security or accessibility.
