import type { ReactNode } from "react";
import { Link } from "wouter";
import { COMPANY } from "@shared/company";
import { CHARGING } from "@/lib/billing";
import { Reading } from "@/components/layout/marketing-layout";

const KEPT: { what: string; why: ReactNode; until: string }[] = [
  { what: "Your name and email", why: "So you can sign in, and your manager can tell whose hours are whose.", until: "Until your manager deletes your account." },
  { what: "Your shifts, clock-ins, breaks and clock-outs", why: "To work out your hours, your pay, and who was late. We note which site it was and whether you used your face, your PIN, or a manager typed it in.", until: "Until your manager deletes them. Employers have to keep records of hours for up to six years." },
  { what: "Each try at clocking in", why: "Where your phone was, what kind of phone and browser it is, whether it worked, and how closely your face matched. It shows a clock-in was genuine, and helps when something goes wrong.", until: "12 months." },
  { what: "The numbers that describe your face", why: "Only if you choose the face check. They're used to check it's you, and for nothing else.", until: "Until you delete them, your account is stopped, or you haven't used them for 12 months." },
  { what: "A record that you agreed to the face check", why: "When you agreed, to which wording, and from which internet address and browser. It proves you were asked.", until: "For as long as you have an account." },
  { what: "Your password and PIN", why: "Scrambled, so we can check them but never read them.", until: "Until you change or delete them, or your account goes." },
  { what: "Codes and links we email you", why: "To check it's really you.", until: "Codes for 7 days, links for 30 days after they run out." },
  ...(!CHARGING ? [] : [{ what: "Billing details, for managers", why: "Your business name, billing email and what you pay for. Your card number goes straight to Stripe. We never see it.", until: "For as long as tax law says we must, which is usually six years." }]),
];

export default function PrivacyPage() {
  return (
    <Reading
      title="Privacy notice"
      intro={
        <>
          <p>What Clock-In Pro knows about you, why, who else sees it, and when it's deleted. In plain words.</p>
          <p className="mt-2 text-base">Last changed on 23 December 2026.</p>
        </>
      }
      sections={[
        {
          id: "who",
          title: "Who's responsible",
          body: (
            <>
              <p><b>If you clock in with it,</b> your employer decides what Clock-In Pro is used for, and is responsible for your data. In legal terms they're the controller. We look after it for them, as their processor, and only do what they ask us to.</p>
              <p><b>If you're a manager,</b> we're responsible for your account{CHARGING && " and billing"} details. The same goes for anyone who visits this website.</p>
              <p>“We” is {COMPANY.name}, company number {COMPANY.number}, {COMPANY.office}. Write to <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>.</p>
            </>
          ),
        },
        {
          id: "what",
          title: "What we keep",
          body: (
            <dl className="border-t border-border">
              {KEPT.map((k) => (
                <div key={k.what} className="border-b border-border py-4">
                  <dt className="font-semibold">{k.what}</dt>
                  <dd className="mt-1 text-muted-foreground">{k.why}</dd>
                  <dd className="mt-1"><b className="font-semibold">How long:</b> {k.until}</dd>
                </div>
              ))}
            </dl>
          ),
        },
        {
          id: "faces",
          title: "Your face",
          body: (
            <>
              <p>The face check is a choice. If you say no, you use a PIN, and it counts just the same.</p>
              <p>If you say yes, the camera takes three pictures when you set up, and two each time you clock in. They're sent to our server, checked while they're in its memory, and thrown away. We don't save them anywhere and we don't send them to anyone else.</p>
              <p>What we save from set-up is a few lists of numbers that describe your face. Our server compares them with new pictures when you clock in. It also compares them with other people's at your workplace when you set up, so one person can't register a face on two accounts.</p>
              <p>The law treats this as specially protected data, and we only use it because you've agreed. You can change your mind at any time: open <b>Me</b>, then <b>Your face</b>, then <b>Delete</b>.</p>
              <p>If the check gets it wrong, use your PIN or ask your manager to put the time in. It never decides anything about your job or your pay by itself.</p>
            </>
          ),
        },
        {
          id: "where-you-are",
          title: "Where you are",
          body: <p>Your phone tells us where it is, and how sure it is, at the moment you clock in, come back from a break or clock out. We use it to check you're at work. We don't follow you in between, and we can't: the app only asks when you press the button.</p>,
        },
        {
          id: "others",
          title: "Who else handles it",
          body: (
            <>
              <p>We don't sell anything to anyone, and there are no adverts. These companies run parts of the service for us:</p>
              <ul>
                <li><b>Neon</b> stores the database, in London.</li>
                <li><b>Railway</b> runs the app, on servers in the Netherlands.</li>
                <li><b>Resend</b> sends our emails, such as set-up links and sign-in codes.</li>
                {CHARGING && <li><b>Stripe</b> takes payments from businesses. It never gets staff details, only how many people there are to pay for.</li>}
              </ul>
              <p>Some of these are American companies. When that means data leaving the UK, it's covered by the contracts UK law asks for. When a manager types in a site's postcode, or says they're standing there, their browser looks up the postcode or the spot with postcodes.io, a free service for UK addresses. The map on that page comes from OpenStreetMap, which sees the manager's internet address and the area they're looking at. Neither gets anything about staff.</p>
              <p>Your manager can see your hours, shifts, and whether you've set up a face or a PIN. They can't see the numbers that describe your face, your PIN or your password.</p>
            </>
          ),
        },
        {
          id: "demo",
          title: "If you try the demo",
          body: <p>You get your own copy of a made-up café. We don't ask who you are, the face check is off, and it doesn't ask your phone where you are. Whatever you type or change is deleted within a day, or as soon as you leave it.</p>,
        },
        {
          id: "cookies",
          title: "Cookies",
          body: <p>One, and it keeps you signed in. Your browser also remembers whether you like the day or night colours, and which workplace you signed in to last. We don't use cookies to track you or to advertise, so there's no banner to click away.</p>,
        },
        {
          id: "rights",
          title: "Your rights",
          body: (
            <>
              <p>You can ask to see what's held about you, have it corrected or deleted, get a copy, or object to how it's used. If you're staff, ask your manager first, since it's theirs to decide, and we'll help them do it. If you'd rather, write to us and we'll pass it on.</p>
              <p>If you're not happy with the answer, you can complain to the Information Commissioner's Office at <a href="https://ico.org.uk/make-a-complaint/" target="_blank" rel="noreferrer">ico.org.uk/make-a-complaint</a> or on 0303 123 1113.</p>
            </>
          ),
        },
        {
          id: "changes",
          title: "If this changes",
          body: <p>We'll change the date at the top, and email managers before anything important is different. If we ever want to use faces for something new, we'll ask each person again. How we protect all this is on the <Link href="/security">security page</Link>.</p>,
        },
      ]}
    />
  );
}
