import Link from "next/link";
import { CONTACT_EMAIL, POLICY_UPDATED } from "@/lib/legal";

export const metadata = {
  title: "Privacy Policy",
  description: "How RezPoint MCP handles your data when Claude works with your Apple Calendar, Reminders, Notes and Contacts.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <main className="policy">
      <article className="policy-card">
        <h1>RezPointMCP Privacy Policy</h1>
        <p className="policy-date">Last Updated: {POLICY_UPDATED}</p>

        <p className="policy-intro">
          RezPointMCP lets Claude read and update your Apple Calendar, Reminders and Notes. This page explains what we store,
          why, and who helps us run the service.
        </p>

        <h2>Information We Collect</h2>
        <ul>
          <li>
            <strong>Account details:</strong> your email address and, if you sign in with Google or Apple, the basic profile
            those services share (name, email). Sign-in, passwords and email verification are handled by our provider,
            Clerk. We never see your password.
          </li>
          <li>
            <strong>iCloud connection (optional):</strong> your Apple ID email and an app-specific password, which we
            encrypt (AES-256-GCM) before storing. It is used only to read and change your calendars and contacts when you
            ask Claude to. Contacts are looked up at that moment and never stored by us. You can disconnect it on your
            dashboard or revoke it at account.apple.com at any time.
          </li>
          <li>
            <strong>Requests for the Mac helper (optional):</strong> when Claude changes Reminders or Notes, the request
            (for example &ldquo;add reminder: call the bank, due Friday&rdquo;) waits in a queue until your Mac picks it up,
            along with the result. Finished requests are deleted after 7 days. Waiting requests expire after 24 hours
            on the Free plan, or stay until your Mac comes back on the Pro plan.
          </li>
          <li>
            <strong>Activity log:</strong> a short description of each change Claude made through RezPointMCP (for
            example &ldquo;Add event Lunch with Sam on Fri at 12:00 PM&rdquo;), when it happened, and, for iCloud Calendar
            changes, a copy of the event so it can be undone. It powers the Activity tab and Undo. Entries are deleted
            after 30 days.
          </li>
          <li>
            <strong>Usage count:</strong> how many changes you made each month, to apply the Free plan&rsquo;s monthly
            allowance.
          </li>
          <li>
            <strong>Settings:</strong> your time zone, your plan, and basic details about your Mac helper (computer name,
            macOS version, when it last checked in).
          </li>
          <li>
            <strong>Connections:</strong> records of the apps you&rsquo;ve allowed (such as Claude) and when they were last
            used. Access tokens are stored only as one-way hashes.
          </li>
          <li>
            <strong>Billing (Pro):</strong> your Stripe customer and subscription IDs and subscription status. Card details
            are collected and stored by Stripe, never by us.
          </li>
          <li>
            <strong>Usage analytics:</strong> anonymous page-view and performance statistics from Vercel Web Analytics and
            Speed Insights, which don&rsquo;t use cookies.
          </li>
        </ul>

        <h2>What We Don&rsquo;t Collect</h2>
        <ul>
          <li>
            We don&rsquo;t copy or keep your calendars, reminders, notes or contacts. They stay in your iCloud account and
            on your devices. The activity log above only covers changes made through RezPointMCP.
          </li>
          <li>We don&rsquo;t sell your data or use it for advertising.</li>
          <li>We don&rsquo;t read your conversations with Claude. We only receive the specific actions Claude asks us to perform.</li>
        </ul>

        <h2>How We Use Information</h2>
        <p>
          Only to run the service: to sign you in, carry out the actions you ask Claude to take, show your setup status,
          manage your plan, and keep the service secure (for example, rate-limiting sign-in and connection attempts).
        </p>

        <h2>Google and Apple Sign-In</h2>
        <p>
          If you sign in with Google or Apple, we receive only your name and email address to create your account. Our use
          of information received from Google APIs adheres to the{" "}
          <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">
            Google API Services User Data Policy
          </a>
          , including the Limited Use requirements.
        </p>

        <h2>Service Providers</h2>
        <p>We use these providers to run RezPointMCP, and they process data on our behalf:</p>
        <ul>
          <li>
            <strong>Vercel</strong>: hosting and analytics
          </li>
          <li>
            <strong>Supabase</strong>: database
          </li>
          <li>
            <strong>Clerk</strong>: sign-in and account emails
          </li>
          <li>
            <strong>Stripe</strong>: payments
          </li>
          <li>
            <strong>Apple iCloud</strong>: receives your calendar and contacts requests when you connect iCloud. When you
            ask Claude to invite people to an event, iCloud emails them the invitation from your Apple ID
          </li>
        </ul>

        <h2>Security</h2>
        <p>
          Data is encrypted in transit (HTTPS). iCloud app-specific passwords are encrypted at rest, and tokens are stored
          only as hashes. Database access is restricted to the application.
        </p>

        <h2>Your Choices</h2>
        <ul>
          <li>Disconnect iCloud, the Mac helper, or any connected app from your dashboard at any time.</li>
          <li>Cancel queued requests from your dashboard before they run.</li>
          <li>See recent changes in the Activity tab. To have your activity log deleted sooner, email us.</li>
          <li>Manage or cancel your subscription through the Stripe customer portal linked on your dashboard.</li>
          <li>
            To get a copy of your data or delete your account, email <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
            We&rsquo;ll respond within 30 days.
          </li>
        </ul>

        <h2>Children&rsquo;s Privacy</h2>
        <p>RezPointMCP isn&rsquo;t intended for children under 13, and we don&rsquo;t knowingly collect their data.</p>

        <h2>Changes to This Policy</h2>
        <p>
          If we change this policy, we&rsquo;ll update the date at the top of this page. Significant changes will be
          announced on the site.
        </p>

        <h2>Contact</h2>
        <p>
          Email: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </p>
        <p>
          See also our <Link href="/terms">Terms of Service</Link>.
        </p>
      </article>
    </main>
  );
}
