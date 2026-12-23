import { Link } from "wouter";
import { COMPANY } from "@shared/company";
import { inWords } from "@shared/price";
import { CHARGING } from "@/lib/billing";
import { Reading } from "@/components/layout/marketing-layout";

export default function TermsPage() {
  return (
    <Reading
      title="Terms"
      intro={
        <>
          <p>The agreement between your business and us. We've kept it short and written it to be read.</p>
          <p className="mt-2 text-base">Last changed on 22 December 2026.</p>
        </>
      }
      sections={[
        {
          id: "who",
          title: "Who it's between",
          body: (
            <p>“We” is {COMPANY.name}, registered in England and Wales, company number {COMPANY.number}, {COMPANY.office}. “You” is the business that signs up. Whoever creates the account agrees to this for the business, and confirms they're allowed to. Clock-In Pro is for businesses, not for personal use.</p>
          ),
        },
        {
          id: "service",
          title: "What you get",
          body: (
            <>
              <p>A web app where your team clocks in and out, and you set the rota, see who's in and get the hours for payroll. We'll keep improving it, and we'll tell you before we take away anything important.</p>
              <p>We'll do our best to keep it running, but we can't promise it will never go down. Keep a way of writing times down for a bad day. You can add them afterwards.</p>
              <p>It counts minutes. It doesn't work out pay, holiday or the minimum wage, so check the hours before you pay anyone.</p>
            </>
          ),
        },
        {
          id: "paying",
          title: "Paying",
          body: !CHARGING ? (
            <ul>
              <li>Clock-In Pro is free at the moment, and we don't ask for a card.</li>
              <li>If we start charging, we'll email you the price at least 30 days before. You won't pay anything unless you choose to carry on and add a card.</li>
            </ul>
          ) : (
            <ul>
              <li>Your first 30 days are free. You add a card when you sign up, and nothing is taken until they're over.</li>
              <li>After that it's {inWords("monthly")}, or {inWords("annual")} if you pay yearly. Managers are free.</li>
              <li>When you add someone partway through, you pay for the part that's left. When you stop someone's account, the unused part comes off your next bill.</li>
              <li>We're not registered for VAT, so there's none to add. If that changes, we'll tell you before it affects your bill.</li>
              <li>If a payment fails we'll try again for a few days and tell you. If it still doesn't go through, clocking in stops until it's paid. Your records stay where they are.</li>
              <li>If we change the price, we'll email you at least 30 days before.</li>
            </ul>
          ),
        },
        {
          id: "leaving",
          title: "Leaving",
          body: (
            <>
              {CHARGING
                ? <p>Cancel whenever you like from Settings. It carries on to the end of what you've paid for, and we don't refund part of a month or year. Download your hours before it ends.</p>
                : <p>Stop whenever you like. Download your hours, then write to <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a> and we'll delete your account.</p>}
              <p>We can end this too, with 30 days' notice{CHARGING && ", and we'll refund what you've paid for time you won't get"}. We can stop your account straight away if it's being used to break the law or harm other people.</p>
            </>
          ),
        },
        {
          id: "yours",
          title: "What's yours to do",
          body: (
            <ul>
              <li>Only add people who work for you, and tell them what Clock-In Pro records about them.</li>
              <li>Let everyone choose between the face check and a PIN, and don't treat anyone worse for their choice.</li>
              <li>Do a data protection impact assessment before your team uses the face check. The <Link href="/security#employers">security page</Link> says what that involves.</li>
              <li>Keep your own password to yourself, and stop the accounts of people who leave.</li>
              <li>Don't try to get into other businesses' data, overload the service, or copy it to sell.</li>
            </ul>
          ),
        },
        {
          id: "data",
          title: "Your team's data",
          body: (
            <>
              <p>Your team's data belongs to you and them, not us. For data protection law you're the controller and we're your processor. This section is the contract the law asks us to have:</p>
              <ul>
                <li><b>What it covers:</b> the names, emails, shifts, hours, clock-in checks and, for those who choose it, the face numbers of the people you add, for as long as you use Clock-In Pro. The <Link href="/privacy#what">privacy notice</Link> has the full list.</li>
                <li><b>Your instructions:</b> we only use it to run Clock-In Pro for you, the way you've set it up. If the law ever makes us do something else with it, we'll tell you first unless we're not allowed to.</li>
                <li><b>Secrecy:</b> anyone at our end who can see it has to keep it confidential.</li>
                <li><b>Safety:</b> we protect it in the ways set out on the <Link href="/security">security page</Link>.</li>
                <li><b>Others who help us:</b> you agree to us using Neon, Railway and Resend, on terms that protect your data as this does. We'll tell you 30 days before we add or swap one, so you can object. We're responsible for what they do with it.</li>
                <li><b>Requests and problems:</b> we'll help you answer people who ask about their data, with impact assessments, and with the regulator. If there's a breach, we'll tell you without delay once we know.</li>
                <li><b>At the end:</b> tell us and we'll delete everything within 30 days. You can download the hours yourself before that.</li>
                <li><b>Checking on us:</b> ask, and we'll show you what you need to see that we're doing all this, and let you or an auditor check.</li>
              </ul>
            </>
          ),
        },
        {
          id: "liability",
          title: "If something goes wrong",
          body: (
            <>
              <p>Nothing here limits what we owe you for death or injury caused by our carelessness, for fraud, or for anything else the law says can't be limited.</p>
              <p>Apart from that, the most we'd owe you in any year is what you paid us in the 12 months before. We're not responsible for lost profits or business, or for losses neither of us could have seen coming.</p>
            </>
          ),
        },
        {
          id: "rest",
          title: "The rest",
          body: (
            <>
              <p>If we change these terms, we'll email you at least 30 days before. If you don't like the change, you can {CHARGING ? "cancel" : "stop using it"} before it starts. The law of England and Wales applies, and its courts deal with any dispute.</p>
              <p>Questions? Write to <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>.</p>
            </>
          ),
        },
      ]}
    />
  );
}
