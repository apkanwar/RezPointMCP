import Link from "next/link";
import PolicyLayout, { type PolicySection } from "@/components/policy-layout";
import { CONTACT_EMAIL, JURISDICTION, OPERATOR, POLICY_UPDATED } from "@/lib/legal";

export const metadata = {
  title: "Privacy Policy",
  description: "How RezPoint MCP handles your data when Claude works with your Apple Calendar, Reminders, Notes and Contacts.",
  alternates: { canonical: "/privacy" },
};

const mail = <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>;

const RETENTION: [string, string][] = [
  ["Account, settings and Apple connection", "Until you disconnect them or delete your account"],
  ["Change record (Activity, including copies kept for undo)", "30 days"],
  ["Mac helper changes and their results", "7 days after they finish. Waiting changes expire after 24 hours on Free; on Pro they wait until your Mac is back"],
  ["Mac helper lookups and their results", "1 day after they finish"],
  ["Connected-app tokens", "Until revoked or expired, then 30 days"],
  ["Monthly change counts", "12 months"],
  ["Rate-limit counters (by IP address)", "1 day"],
  ["Billing identifiers (Stripe customer and subscription IDs)", "Until you delete your account. Stripe keeps its own records as the law requires"],
];

const sections: PolicySection[] = [
  {
    id: "who",
    title: "Who we are",
    body: (
      <p>
        RezPoint MCP is operated by {OPERATOR}, based in {JURISDICTION} (&ldquo;RezPoint&rdquo;, &ldquo;we&rdquo;,
        &ldquo;us&rdquo;). We&rsquo;re responsible for the personal information described here. Our privacy contact
        is {mail}.
      </p>
    ),
  },
  {
    id: "collect",
    title: "What we collect",
    body: (
      <ul>
        <li>
          <strong>Account:</strong> your email address. If you sign in with Google or Apple, we receive your name and
          email. Sign-in, passwords and email verification are handled by Clerk; we never see your password.
        </li>
        <li>
          <strong>Apple connection (optional):</strong> your Apple ID email and an app-specific password. The password
          is encrypted (AES-256-GCM) before it&rsquo;s stored, with a key kept separately from the database.
        </li>
        <li>
          <strong>Mac helper (optional):</strong> your Mac&rsquo;s computer name, macOS version, helper version, time
          zone and when it last checked in.
        </li>
        <li>
          <strong>Settings:</strong> your time zone, your plan and the dashboard page you open by default.
        </li>
        <li>
          <strong>Connected apps:</strong> which apps you&rsquo;ve allowed (such as Claude), when they connected and
          when they were last used. Access tokens are stored only as one-way hashes.
        </li>
        <li>
          <strong>Billing (Pro):</strong> your Stripe customer and subscription IDs, subscription status and renewal
          date. Card details go to Stripe; we never see them.
        </li>
        <li>
          <strong>Usage:</strong> a monthly count of changes, for the Free plan limit.
        </li>
        <li>
          <strong>Technical information:</strong> IP addresses, used briefly to rate-limit iCloud connection attempts
          and app registrations, and the request logs our hosting provider keeps. Vercel Web Analytics and Speed
          Insights measure page views and performance without cookies.
        </li>
      </ul>
    ),
  },
  {
    id: "passes",
    title: "What passes through RezPoint",
    body: (
      <>
        <p>
          When Claude (or another app you connect) asks for something, RezPoint MCP reads or changes it in iCloud or
          on your Mac and returns the result. That can include event details (title, time, place, notes and guests),
          contact details (names, email addresses, phone numbers, addresses, birthdays and notes), reminders and the
          text of your notes.
        </p>
        <ul>
          <li>
            <strong>iCloud Calendar and Contacts:</strong> requests go straight to iCloud and the results aren&rsquo;t
            stored, apart from the change record below.
          </li>
          <li>
            <strong>Mac helper (Reminders, Notes, and Calendar without iCloud):</strong> each request and its result
            are held in our queue until your Mac picks it up and reports back, including lookups such as the text of a
            note you asked Claude to read. They&rsquo;re deleted on the schedule in{" "}
            <a href="#retention">How long we keep it</a>.
          </li>
          <li>
            <strong>Change record:</strong> for each change Claude makes, we keep a short summary and the details sent
            with it (for example the event, contact or note fields). For iCloud Calendar changes we also keep a copy of
            the event as it was, so you can undo the change. This powers your Activity tab.
          </li>
        </ul>
        <p>
          We don&rsquo;t keep copies of your calendars, reminders, notes or contacts beyond this, and we never see your
          conversations with Claude: only the requests Claude sends to the connector reach us.
        </p>
      </>
    ),
  },
  {
    id: "use",
    title: "How we use it",
    body: (
      <>
        <p>Only to provide RezPoint MCP:</p>
        <ul>
          <li>to sign you in and carry out the requests you make through Claude;</li>
          <li>to show your setup status, queue and activity, and to undo changes;</li>
          <li>to apply plan limits and manage billing;</li>
          <li>to keep the service secure, for example by rate-limiting and preventing abuse;</li>
          <li>to answer you when you contact us.</li>
        </ul>
        <p>
          We don&rsquo;t sell your information, use it for advertising, or use it to train AI models.
        </p>
      </>
    ),
  },
  {
    id: "recipients",
    title: "Who receives it",
    body: (
      <>
        <ul>
          <li>
            <strong>Claude and other apps you connect.</strong> The app that sends a request receives its result, such
            as the events, contacts or note text it asked for. Claude is provided by Anthropic, which handles that
            information under its own terms and privacy policy. You choose which apps to connect, and you can disconnect
            them on your dashboard.
          </li>
          <li>
            <strong>Service providers</strong>, which process information for us under their agreements with us:
            <ul>
              <li>Vercel: hosting, request logs and analytics (United States)</li>
              <li>Supabase: database, hosted on Amazon Web Services in the United States (us-east-1)</li>
              <li>Clerk: sign-in and account emails (United States)</li>
              <li>Stripe: payments and billing</li>
            </ul>
          </li>
          <li>
            <strong>Apple iCloud</strong>, your own Apple account, receives your calendar and contacts requests. When
            you ask Claude to invite people to an event, iCloud emails the invitation from your Apple ID.
          </li>
          <li>
            <strong>Legal reasons:</strong> if the law requires it, or to protect the rights and safety of our users or
            the service.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "where",
    title: "Where it’s stored",
    body: (
      <p>
        We&rsquo;re based in Canada, but our service providers store and process information in the United States and
        possibly other countries. While it&rsquo;s there, it&rsquo;s subject to those countries&rsquo; laws, and
        their courts, law enforcement and national security authorities may be able to access it.
      </p>
    ),
  },
  {
    id: "cookies",
    title: "Cookies and similar technologies",
    body: (
      <>
        <ul>
          <li>
            <strong>Sign-in:</strong> Clerk sets cookies that keep you signed in. They&rsquo;re needed for the
            dashboard and connecting Claude.
          </li>
          <li>
            <strong>Checkout:</strong> when you open Pro checkout, Stripe sets cookies to process the payment and
            prevent fraud.
          </li>
          <li>
            <strong>Your browser&rsquo;s storage:</strong> the dashboard remembers which notice you dismissed.
          </li>
        </ul>
        <p>
          We don&rsquo;t use advertising or cross-site tracking cookies, and our analytics don&rsquo;t use cookies.
          Because we only use what&rsquo;s needed to provide the service, we don&rsquo;t show a cookie banner. You can
          block cookies in your browser, but signing in won&rsquo;t work without them.
        </p>
      </>
    ),
  },
  {
    id: "retention",
    title: "How long we keep it",
    body: (
      <>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Information</th>
                <th scope="col">Kept for</th>
              </tr>
            </thead>
            <tbody>
              {RETENTION.map(([what, kept]) => (
                <tr key={what}>
                  <th scope="row">{what}</th>
                  <td>{kept}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          A daily job deletes information when its period ends. When you delete your account, everything above is
          removed from our database straight away. Copies can remain in our database provider&rsquo;s backups for a
          short time until they&rsquo;re overwritten.
        </p>
      </>
    ),
  },
  {
    id: "rights",
    title: "Your choices and rights",
    body: (
      <ul>
        <li>
          <strong>Delete your account:</strong> open the account menu, choose <strong>Settings</strong>, then{" "}
          <strong>Delete account</strong>. You can also email us.
        </li>
        <li>
          <strong>Disconnect:</strong> disconnect iCloud and connected apps on your <Link href="/dashboard">dashboard</Link>,
          cancel waiting changes in the Queue tab, and remove the Mac helper with the uninstall command shown there.
          You can also revoke the app-specific password at account.apple.com.
        </li>
        <li>
          <strong>Access and correction:</strong> change your email in the account menu and your time zone on the
          dashboard. To get a copy of your information or correct anything else, email {mail}. We reply within 30
          days.
        </li>
        <li>
          <strong>Billing:</strong> manage or cancel Pro in Stripe&rsquo;s billing portal, linked from the account menu.
        </li>
        <li>
          <strong>Complaints:</strong> please contact us first. You can also complain to the{" "}
          <a href="https://www.priv.gc.ca/" target="_blank" rel="noreferrer">
            Office of the Privacy Commissioner of Canada
          </a>{" "}
          or the privacy regulator where you live.
        </li>
      </ul>
    ),
  },
  {
    id: "security",
    title: "Security and breaches",
    body: (
      <p>
        Information is encrypted in transit (HTTPS). App-specific passwords are encrypted at rest and access tokens are
        stored only as hashes. The database can only be reached through functions that check a valid token. If a breach
        creates a real risk of significant harm, we&rsquo;ll notify the people affected and the Privacy Commissioner of
        Canada as the law requires, and we keep a record of every breach.
      </p>
    ),
  },
  {
    id: "age",
    title: "Age",
    body: (
      <p>
        You must be at least 18 to use RezPoint MCP. It isn&rsquo;t meant for children, and if we learn that a child
        has an account, we&rsquo;ll delete it.
      </p>
    ),
  },
  {
    id: "sign-in",
    title: "Google and Apple sign-in",
    body: (
      <p>
        If you sign in with Google or Apple, we receive only your name and email address to create your account. Our use
        of information received from Google APIs adheres to the{" "}
        <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">
          Google API Services User Data Policy
        </a>
        , including the Limited Use requirements.
      </p>
    ),
  },
  {
    id: "changes",
    title: "Changes to this policy",
    body: (
      <p>
        When we change this policy, we&rsquo;ll update the date at the top of this page. If a change affects how we use
        information you&rsquo;ve already given us, we&rsquo;ll ask for your consent where the law requires it.
      </p>
    ),
  },
  {
    id: "contact",
    title: "Contact",
    body: (
      <p>
        Questions or requests about your privacy: {mail}. {OPERATOR}, {JURISDICTION}.
      </p>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <PolicyLayout
      title="Privacy Policy"
      updated={POLICY_UPDATED}
      intro={
        <p className="lede">
          RezPoint MCP lets Claude read and update your Apple Calendar, Contacts, Reminders and Notes. This policy
          explains what information that involves, where it goes and how long we keep it.
        </p>
      }
      sections={sections}
    />
  );
}
