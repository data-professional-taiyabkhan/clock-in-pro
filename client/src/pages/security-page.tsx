import { Link } from "wouter";
import { COMPANY } from "@shared/company";
import { Reading } from "@/components/layout/marketing-layout";

export default function SecurityPage() {
  return (
    <Reading
      title="How we look after your team's data"
      intro={<p>You're trusting us with people's hours and, if they choose it, their faces. Here's exactly what happens to both, and what we can't promise.</p>}
      sections={[
        {
          id: "face-check",
          title: "The face check",
          body: (
            <>
              <p>When someone clocks in with their face, the phone finds it and asks them to look straight ahead, then turn their head. It sends two pictures to our server. The server checks that:</p>
              <ul>
                <li>it's a real person, not a photo or an ID card held up to the camera</li>
                <li>the whole face can be seen, with nothing in front of it</li>
                <li>it's the same person who set up the account</li>
                <li>the phone is inside your boundary</li>
              </ul>
              <p>Then the pictures are thrown away. They're never saved, and never sent to another company. What we keep from set-up is a list of numbers that describes the face. You can't turn it back into a photo.</p>
            </>
          ),
        },
        {
          id: "limits",
          title: "What it can't promise",
          body: (
            <>
              <p>No face check is perfect. It will sometimes turn away the right person, usually because it's too dark, and that's what the PIN is for. We don't claim it would stop somebody very determined with a good video of a colleague.</p>
              <p>That's why it isn't the only check. A clock-in also has to come from inside your boundary, and anything unusual, like clocking out a long way from work, is flagged for you to look at.</p>
            </>
          ),
        },
        {
          id: "choice",
          title: "A real choice for staff",
          body: (
            <>
              <p>Nobody is made to use their face. The first time they open Clock-In Pro, staff choose between a face check and a PIN, shown side by side. If they pick their face, they read what we keep and agree to it first.</p>
              <p>They can switch whenever they like. Deleting their face takes one tap in their own settings, and it's gone from our database straight away. If you'd rather not use faces at all, you can turn the face check off for everyone.</p>
            </>
          ),
        },
        {
          id: "employers",
          title: "If you're the employer",
          body: (
            <>
              <p>Checking who someone is from their face is specially protected by UK data protection law. As the employer, a few things are yours to do before your team starts using it:</p>
              <ol>
                <li>Write down why you want it, what could go wrong, and why it's worth it. This is called a data protection impact assessment, and the regulator has <a href="https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/accountability-and-governance/guide-to-accountability-and-governance/data-protection-impact-assessments/" target="_blank" rel="noreferrer">a guide and a form</a>.</li>
                <li>Tell your team what it does, and that a PIN is just as good. Don't treat anyone differently for choosing the PIN.</li>
                <li>Read the regulator's page on <a href="https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/employment/monitoring-workers/can-we-use-biometric-data-for-time-and-attendance-control-and-monitoring/" target="_blank" rel="noreferrer">using faces and fingerprints for timekeeping</a>.</li>
              </ol>
              <p>If that sounds like more than you want to take on, start with PINs. Everything else works the same.</p>
            </>
          ),
        },
        {
          id: "accounts",
          title: "Keeping accounts safe",
          body: (
            <ul>
              <li>Managers confirm every sign-in with a code sent to their email, because they can see everyone's hours.</li>
              <li>Passwords and PINs are scrambled before they're saved. Nobody can read them back, including us.</li>
              <li>After too many wrong tries, signing in, PINs and the face check all lock for a while.</li>
              <li>Stopping someone's account signs them out everywhere at once.</li>
              <li>Every request is checked against the workplace it came from, and we test that one business can't reach another's records.</li>
            </ul>
          ),
        },
        {
          id: "where",
          title: "Where it's kept",
          body: (
            <>
              <p>Your data is stored in a database in London, run by Neon. The app itself runs on Railway's servers in the Netherlands. Everything is encrypted on its way between your phone, our server and the database.</p>
              <p>The <Link href="/privacy">privacy notice</Link> lists what we keep, why, and when it's deleted.</p>
            </>
          ),
        },
        {
          id: "report",
          title: "Found a problem?",
          body: <p>Tell us at <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>. We'd rather hear it from you first, and we'll write back.</p>,
        },
      ]}
    />
  );
}
