import Link from "next/link";
import { CONTACT_EMAIL, POLICY_UPDATED } from "@/lib/legal";

export const metadata = {
  title: "Terms of Service",
  description: "The terms for using RezPoint MCP, the Claude connector for Apple Calendar, Reminders, Notes and Contacts.",
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return (
    <main className="policy">
      <article className="policy-card">
        <h1>RezPointMCP Terms of Service</h1>
        <p className="policy-date">Last Updated: {POLICY_UPDATED}</p>

        <p className="policy-intro">
          These terms cover your use of RezPointMCP at mcp.rezpoint.xyz. By creating an account you agree to them.
        </p>

        <h2>The Service</h2>
        <p>
          RezPointMCP connects Claude to your Apple Calendar, Reminders and Notes. Calendar works through iCloud when you
          connect it. Reminders and Notes work through an optional helper on your Mac, which must be on and signed in for
          changes to run. RezPointMCP is an independent project and is not affiliated with or endorsed by Apple Inc. or
          Anthropic.
        </p>

        <h2>Your Account</h2>
        <ul>
          <li>You need a valid email address, and you&rsquo;re responsible for activity on your account.</li>
          <li>Keep your install command and any private connector URL secret. Anyone who has them can act on your account.</li>
          <li>You must be at least 13, and old enough to agree to these terms where you live.</li>
        </ul>

        <h2>Acceptable Use</h2>
        <p>
          Don&rsquo;t misuse the service. For example, don&rsquo;t try to access other people&rsquo;s accounts or data,
          interfere with the service, get around rate limits, or use it for anything unlawful.
        </p>

        <h2>Changes Made on Your Behalf</h2>
        <p>
          RezPointMCP carries out the actions Claude requests, such as creating, changing or deleting events, reminders
          and notes. Review what Claude proposes, especially deletions. We aren&rsquo;t responsible for changes made
          at your or Claude&rsquo;s request, or for queued changes that expire before your Mac comes online.
        </p>

        <h2>Plans and Billing</h2>
        <ul>
          <li>
            The Free plan is provided as is and includes 200 changes a month (looking things up doesn&rsquo;t count). The
            allowance resets on the 1st of each month (UTC).
          </li>
          <li>
            Pro is a subscription billed monthly or yearly through Stripe. You can switch between monthly and yearly in
            the customer portal; Stripe adjusts the charge for the time left.
          </li>
          <li>
            You can cancel at any time from the customer portal linked on your dashboard. Pro stays active until the end of
            the billing period you&rsquo;ve paid for, and isn&rsquo;t refunded for partial periods unless the law requires it.
          </li>
          <li>We may change prices with advance notice. Changes apply from your next billing period.</li>
        </ul>

        <h2>Availability</h2>
        <p>
          We work to keep RezPointMCP running, but it&rsquo;s provided &ldquo;as is&rdquo; without warranties. It depends
          on third-party services (Apple iCloud, Claude, and our hosting and payment providers) that we don&rsquo;t control.
          We may change or discontinue features, and will give reasonable notice of significant changes where we can.
        </p>

        <h2>Limitation of Liability</h2>
        <p>
          To the extent the law allows, RezPointMCP isn&rsquo;t liable for indirect or consequential damages, or for loss of
          data. Our total liability is limited to what you paid us in the 12 months before the claim.
        </p>

        <h2>Ending Your Account</h2>
        <p>
          You can stop using the service at any time. To delete your account, email{" "}
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. We may suspend accounts that break these terms.
        </p>

        <h2>Privacy</h2>
        <p>
          See our <Link href="/privacy">privacy policy</Link> for what we collect and how we use it.
        </p>

        <h2>Contact</h2>
        <p>
          Email: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </p>
      </article>
    </main>
  );
}
