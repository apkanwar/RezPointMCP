import Link from "next/link";
import PolicyLayout, { type PolicySection } from "@/components/policy-layout";
import { CONTACT_EMAIL } from "@/lib/legal";
import { MCP_PATH } from "@/lib/oauth";
import { SITE_URL } from "@/lib/site";

// Public documentation: readable without an account, so it can be linked from
// Claude's connector directory.
export const metadata = {
  title: "Help and documentation",
  description:
    "How to set up RezPoint MCP, what Claude can do with your Apple Calendar, Reminders, Notes and Contacts, and how to fix common problems.",
  alternates: { canonical: "/docs" },
};

const mail = <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>;

const sections: PolicySection[] = [
  {
    id: "need",
    title: "What you need",
    body: (
      <ul>
        <li>
          <strong>A RezPoint MCP account.</strong> It&rsquo;s free, and you can create one while connecting.
        </li>
        <li>
          <strong>For Calendar and Contacts:</strong> an Apple account with iCloud and an app-specific password from
          account.apple.com. No Mac needed.
        </li>
        <li>
          <strong>For Reminders and Notes:</strong> a Mac signed in to your iCloud, with our free Mac helper installed.
          Apple has no web service for these two apps.
        </li>
      </ul>
    ),
  },
  {
    id: "setup",
    title: "Set it up",
    body: (
      <ul>
        <li>
          <strong>Sign in</strong> on the <Link href="/dashboard">dashboard</Link> and open <strong>Setup</strong>.
        </li>
        <li>
          <strong>Connect iCloud:</strong> create an app-specific password at account.apple.com (Sign-In and Security →
          App-Specific Passwords), then enter it on the dashboard with your Apple ID email. RezPoint receives this key and
          stores it encrypted, and you can revoke it at account.apple.com anytime. Never enter your Apple Account password;
          the form doesn&rsquo;t accept it.
        </li>
        <li>
          <strong>Install the Mac helper (optional):</strong> click <strong>Get install command</strong>, run it in
          Terminal on your Mac, and allow access when macOS asks.
        </li>
        <li>
          <strong>Connect Claude:</strong> add the connector in Claude&rsquo;s connector settings. If you&rsquo;re adding
          it as a custom connector, use the address <code>{`${SITE_URL}${MCP_PATH}`}</code>. Sign in when asked and click{" "}
          <strong>Allow</strong>.
        </li>
      </ul>
    ),
  },
  {
    id: "examples",
    title: "Things to ask Claude",
    body: (
      <ul>
        <li>
          <strong>&ldquo;What&rsquo;s on my calendar tomorrow, and when am I free for an hour?&rdquo;</strong> Claude
          lists your events and suggests open times.
        </li>
        <li>
          <strong>&ldquo;Invite Sam to lunch on Friday at noon.&rdquo;</strong> Claude finds Sam in your contacts and
          adds the event. iCloud emails the invitation from your Apple ID.
        </li>
        <li>
          <strong>&ldquo;Remind me to pay rent on the 1st of every month.&rdquo;</strong> Claude adds a repeating
          reminder. Needs the Mac helper.
        </li>
        <li>
          <strong>&ldquo;Find my packing list in Notes and add sunscreen.&rdquo;</strong> Claude finds the note and adds
          to the end of it. Needs the Mac helper.
        </li>
      </ul>
    ),
  },
  {
    id: "tools",
    title: "What Claude can do",
    body: (
      <>
        <ul>
          <li>
            <strong>Calendar:</strong> list calendars and events, find free time, and create, change or delete events,
            including repeating events and invitations.
          </li>
          <li>
            <strong>Contacts:</strong> search, add and update contacts. It can&rsquo;t delete them.
          </li>
          <li>
            <strong>Reminders:</strong> list, create, change, complete, move or delete reminders.
          </li>
          <li>
            <strong>Notes:</strong> list folders, search, read, create, change or delete notes.
          </li>
          <li>
            <strong>Queue and activity:</strong> check what&rsquo;s connected, see, edit or cancel changes waiting for
            your Mac, and list recent changes. On Pro, undo iCloud Calendar changes.
          </li>
        </ul>
        <p>
          Claude can ask before using a tool. You choose which tools need your approval in Claude&rsquo;s connector
          settings.
        </p>
      </>
    ),
  },
  {
    id: "limits",
    title: "Limits",
    body: (
      <ul>
        <li>Free includes 200 changes a month. Looking things up is unlimited. Pro has no monthly limit.</li>
        <li>
          When your Mac is off, Reminders and Notes can&rsquo;t be read. Changes to them wait up to 24 hours on Free, or
          until your Mac is back on Pro.
        </li>
        <li>Changing or deleting a repeating event affects the whole series.</li>
        <li>Undo covers iCloud Calendar changes only.</li>
      </ul>
    ),
  },
  {
    id: "troubleshooting",
    title: "Fix a problem",
    body: (
      <ul>
        <li>
          <strong>iCloud rejects your password:</strong> use an app-specific password, not your normal Apple ID password.
          If you revoked it, create a new one and reconnect iCloud on the dashboard.
        </li>
        <li>
          <strong>Reminders or Notes don&rsquo;t answer:</strong> make sure your Mac is on, awake and online, and that the
          dashboard shows the Mac helper as connected.
        </li>
        <li>
          <strong>You clicked &ldquo;Don&rsquo;t Allow&rdquo; on your Mac:</strong> open System Settings → Privacy &amp;
          Security → Automation, find osascript, and switch on Calendar, Reminders and Notes.
        </li>
        <li>
          <strong>Claude says the Mac helper is too old:</strong> in Setup, click{" "}
          <strong>Reinstall or move to another Mac</strong> and run the new command on your Mac.
        </li>
        <li>
          <strong>Times are wrong:</strong> check your time zone on the dashboard.
        </li>
        <li>
          <strong>Claude can&rsquo;t connect:</strong> disconnect RezPoint MCP in Claude&rsquo;s connector settings, then
          connect it again.
        </li>
      </ul>
    ),
  },
  {
    id: "data",
    title: "Your data and disconnecting",
    body: (
      <p>
        The <Link href="/privacy">Privacy Policy</Link> lists what we store and for how long. You can disconnect iCloud or
        Claude on the dashboard at any time, and delete your account under <strong>Settings</strong> in the account menu.
      </p>
    ),
  },
  {
    id: "support",
    title: "Get help",
    body: <p>Email {mail} with questions, problems or security concerns.</p>,
  },
];

export default function DocsPage() {
  return (
    <PolicyLayout
      title="RezPoint MCP Help"
      updated="Dec 27, 2026"
      intro={
        <p>
          RezPoint MCP connects Claude to your Apple Calendar, Contacts, Reminders and Notes, so you can look things up
          and make changes by asking. It&rsquo;s made by RezPoint Inc. and isn&rsquo;t affiliated with Apple or Anthropic.
        </p>
      }
      sections={sections}
    />
  );
}
