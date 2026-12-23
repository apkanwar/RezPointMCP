import Link from "next/link";
import PolicyLayout, { type PolicySection } from "@/components/policy-layout";
import { CONTACT_EMAIL, JURISDICTION, OPERATOR, TERMS_UPDATED } from "@/lib/legal";

export const metadata = {
  title: "Terms of Service",
  description: "The terms for using RezPoint MCP, the Claude connector for Apple Calendar, Reminders, Notes and Contacts.",
  alternates: { canonical: "/terms" },
};

const mail = <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>;

const sections: PolicySection[] = [
  {
    id: "agreement",
    title: "Who you’re agreeing with",
    body: (
      <p>
        RezPoint MCP is provided by {OPERATOR}, based in {JURISDICTION} (&ldquo;RezPoint&rdquo;, &ldquo;we&rdquo;,
        &ldquo;us&rdquo;). These terms cover your use of RezPoint MCP at mcp.rezpoint.xyz, its Mac helper and the
        RezPoint Checklist shortcut. By creating an account, you agree to them.
      </p>
    ),
  },
  {
    id: "service",
    title: "The service",
    body: (
      <p>
        RezPoint MCP connects Claude, and other apps that support the Model Context Protocol, to your Apple Calendar,
        Contacts, Reminders and Notes. Calendar and Contacts work through iCloud when you connect it. Reminders and
        Notes work through an optional helper on your Mac, which must be on, awake and signed in for changes to run.
        RezPoint MCP is independent and isn&rsquo;t affiliated with or endorsed by Apple Inc. or Anthropic.
      </p>
    ),
  },
  {
    id: "account",
    title: "Your account",
    body: (
      <ul>
        <li>You must be at least 18 years old.</li>
        <li>You need a valid email address, and you&rsquo;re responsible for activity on your account.</li>
        <li>
          Keep your install command and any private connector URL secret. Anyone who has them can act on your account.
        </li>
      </ul>
    ),
  },
  {
    id: "use",
    title: "Acceptable use",
    body: (
      <p>
        Don&rsquo;t misuse the service. For example, don&rsquo;t try to access other people&rsquo;s accounts or data,
        interfere with the service, get around plan limits or rate limits, or use it to send spam or for anything
        unlawful.
      </p>
    ),
  },
  {
    id: "actions",
    title: "Changes made on your behalf",
    body: (
      <>
        <p>
          RezPoint MCP carries out the actions Claude requests, such as creating, changing or deleting events, contacts,
          reminders and notes, and sending invitations from your Apple ID. Review what Claude proposes, especially
          deletions and invitations. We aren&rsquo;t responsible for changes made at your or Claude&rsquo;s request, or
          for queued changes that expire before your Mac comes online.
        </p>
        <p>
          To set up checklists and rename some notes, the Mac helper briefly adds a note of its own, such as a copy of
          the note it&rsquo;s renaming, and then deletes it. Deleted notes stay in Recently Deleted for a while. If a
          rename might have changed anything else in the note, the helper keeps the copy instead and tells Claude which
          folder it&rsquo;s in.
        </p>
      </>
    ),
  },
  {
    id: "third-parties",
    title: "Other services",
    body: (
      <p>
        RezPoint MCP relies on services we don&rsquo;t control, including Apple iCloud, Claude and our hosting, sign-in
        and payment providers. Your use of Claude is governed by Anthropic&rsquo;s terms, and your Apple account by
        Apple&rsquo;s. Whether you can add a custom connector depends on your Claude plan.
      </p>
    ),
  },
  {
    id: "billing",
    title: "Plans and billing",
    body: (
      <ul>
        <li>
          The Free plan includes 200 changes a month; looking things up doesn&rsquo;t count. The allowance resets on
          the 1st of each month (UTC).
        </li>
        <li>
          Pro is a subscription, priced in US dollars and billed in advance monthly or yearly through Stripe. Any
          applicable taxes are shown at checkout.
        </li>
        <li>
          <strong>Pro renews automatically</strong> at the end of each billing period, at the price then in effect,
          until you cancel.
        </li>
        <li>
          You can cancel at any time in the billing portal, linked from the account menu. Pro stays active until the end
          of the period you&rsquo;ve paid for. We don&rsquo;t refund partial periods, except where the law requires
          it.
        </li>
        <li>
          You can switch between monthly and yearly in the billing portal; Stripe adjusts the charge for the time left.
        </li>
        <li>
          We&rsquo;ll give you notice before a price change. It applies from your next billing period, and you can
          cancel before then.
        </li>
      </ul>
    ),
  },
  {
    id: "your-data",
    title: "Your data",
    body: (
      <p>
        Your calendars, contacts, reminders and notes stay yours. You let us process them only to provide the service,
        as described in our <Link href="/privacy">Privacy Policy</Link>.
      </p>
    ),
  },
  {
    id: "availability",
    title: "Availability",
    body: (
      <p>
        We work to keep RezPoint MCP running, but to the extent the law allows, it&rsquo;s provided &ldquo;as is&rdquo;
        without warranties. We may change or discontinue features, and we&rsquo;ll give reasonable notice of significant
        changes where we can.
      </p>
    ),
  },
  {
    id: "liability",
    title: "Limitation of liability",
    body: (
      <p>
        To the extent the law allows, RezPoint isn&rsquo;t liable for indirect or consequential damages, or for loss of
        data, and our total liability is limited to what you paid us in the 12 months before the claim.
      </p>
    ),
  },
  {
    id: "ending",
    title: "Ending your account",
    body: (
      <p>
        You can stop using the service and delete your account at any time from <strong>Settings</strong> in the account
        menu. We may suspend or close accounts that break these terms; if we do, we&rsquo;ll tell you why unless the law
        prevents it. When an account is deleted, its data is removed as described in the{" "}
        <Link href="/privacy#retention">Privacy Policy</Link>.
      </p>
    ),
  },
  {
    id: "changes",
    title: "Changes to these terms",
    body: (
      <p>
        We may update these terms. We&rsquo;ll change the date at the top, and for significant changes we&rsquo;ll give
        you notice before they take effect. If you don&rsquo;t agree, you can delete your account; continuing to use the
        service means you accept the updated terms.
      </p>
    ),
  },
  {
    id: "law",
    title: "Governing law",
    body: (
      <>
        <p>
          These terms are governed by the laws of the Province of Ontario and the federal laws of Canada that apply
          there, and disputes go to the courts of Ontario.
        </p>
        <p>
          Nothing in these terms takes away rights you have under consumer protection laws that can&rsquo;t be waived,
          including those of the place where you live.
        </p>
      </>
    ),
  },
  {
    id: "general",
    title: "General",
    body: (
      <p>
        These terms and the Privacy Policy are the whole agreement between you and us about RezPoint MCP. If part of
        them can&rsquo;t be enforced, the rest still applies. Not enforcing a term isn&rsquo;t a waiver of it. Apple,
        iCloud, Calendar, Reminders and Notes are trademarks of Apple Inc.; Claude is a trademark of Anthropic.
      </p>
    ),
  },
  {
    id: "contact",
    title: "Contact",
    body: (
      <p>
        {mail}. {OPERATOR}, {JURISDICTION}.
      </p>
    ),
  },
];

export default function TermsPage() {
  return (
    <PolicyLayout
      title="RezPointMCP Terms of Service"
      updated={TERMS_UPDATED}
      intro={
        <p>
          The rules for using RezPoint MCP, including how the Free and Pro plans, renewals and cancellations work.
        </p>
      }
      sections={sections}
    />
  );
}
