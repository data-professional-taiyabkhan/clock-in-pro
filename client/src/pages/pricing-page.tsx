import { useState } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { MarketingLayout, Questions } from "@/components/layout/marketing-layout";
import { FLAT, PRICES, bill, billLines, inWords, pounds, type Plan } from "@shared/price";
import { CHARGING, START } from "@/lib/billing";
import { count } from "@/lib/format";
import { cn } from "@/lib/utils";

const CHOICE = { q: "Do my staff have to use their face?", a: "No. Everyone chooses between a quick face check and a PIN, and can change their mind. The law expects a real choice, so we built it that way." };
const NO_PHONE = { q: "What if someone hasn't got a smartphone?", a: "They can clock in with their PIN from any phone, tablet or computer that's at work and has a web browser, once they've signed in on it." };

const QUESTIONS = [
  { q: "What do I pay today?", a: "Nothing. You add a card when you sign up, and the first payment is taken after 30 days. Cancel before then and you pay nothing at all." },
  { q: "Who counts?", a: "Anyone on your team who can clock in. Managers are free, however many you have. When someone leaves you stop their account, and they come off the count that day." },
  { q: "What if someone starts halfway through the month?", a: FLAT ? `Nothing changes until more than ${PRICES.monthly.covers} of you clock in. After that you pay for each extra person from the day they start.` : "You pay for the days they're there. Stripe works out the difference and puts it on your next bill." },
  CHOICE,
  NO_PHONE,
  { q: "Can I get out of it?", a: "Whenever you like, from Settings. It carries on to the end of what you've already paid for, then stops. There's no contract to see out." },
];

const FREE_QUESTIONS = [
  { q: "Will it always be free?", a: "Probably not. When we start charging, we'll email you the price at least 30 days before. You'd have to add a card yourself for anything to be taken, so nothing starts by itself." },
  { q: "Do I need a card to sign up?", a: "No. We don't ask for one." },
  { q: "How many people can I add?", a: "Everyone who works for you, at every site you have." },
  CHOICE,
  NO_PHONE,
  { q: "What if I stop using it?", a: "Download your hours as a spreadsheet, then tell us and we'll delete everything. There's no contract to see out." },
];

/** What this page says until we start charging. */
function FreeForNow() {
  return (
    <MarketingLayout>
      <section className="mx-auto max-w-6xl px-4 pb-16 pt-14 sm:px-6 lg:pt-20">
        <h1 className="max-w-3xl text-balance font-brand text-[clamp(3.25rem,9vw,6rem)] font-extrabold leading-[0.9]">It's free for now</h1>
        <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted-foreground">Clock-In Pro is new. While we get going it costs nothing, with everything included.</p>
        <Button asChild size="lg" className="mt-9"><Link href="/signup">{START}</Link></Button>
      </section>
      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="grid gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)]">
          <h2 className="font-brand text-5xl font-extrabold leading-[0.95]">What people ask</h2>
          <Questions items={FREE_QUESTIONS} />
        </div>
      </section>
    </MarketingLayout>
  );
}

export default CHARGING ? PricingPage : FreeForNow;

function PricingPage() {
  const [people, setPeople] = useState(8);
  const [plan, setPlan] = useState<Plan>("monthly");
  const total = bill(plan, people);

  return (
    <MarketingLayout>
      <section className="mx-auto max-w-6xl px-4 pb-16 pt-14 sm:px-6 lg:pt-20">
        <h1 className="max-w-3xl text-balance font-brand text-[clamp(3.25rem,9vw,6rem)] font-extrabold leading-[0.9]">{FLAT ? "One price for the whole team" : "Pay for the people who clock in"}</h1>
        <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted-foreground">{FLAT ? "Everyone and everything included" : "One price for each person, with everything included"}. Your first month is free, and so are managers.</p>

        <div className="mt-14 grid items-center gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]">
          <div>
            <div role="radiogroup" aria-label="How to pay" className="inline-flex rounded-2xl bg-secondary p-1">
              {(["monthly", "annual"] as const).map((p) => (
                <button key={p} type="button" role="radio" aria-checked={plan === p} onClick={() => setPlan(p)} className={cn("h-11 rounded-xl px-5 text-[15px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", plan === p ? "bg-foreground text-background" : "text-muted-foreground")}>
                  {p === "monthly" ? "Pay monthly" : "Pay yearly"}
                </button>
              ))}
            </div>
            <p className="mt-7 text-lg font-semibold" id="people">How many of you clock in?</p>
            <Slider aria-labelledby="people" className="mt-3 max-w-xl" min={1} max={60} step={1} value={[people]} onValueChange={([v]) => setPeople(v)} />
            <p className="mt-4 font-brand text-[2.6rem] font-extrabold leading-none">{people === 60 ? "60 people or more" : count(people, "person", "people")}</p>
            <p className="mt-2 max-w-md text-base leading-relaxed text-muted-foreground">{inWords(plan)}.</p>
          </div>

          {/* A till receipt: what you'd pay, added up */}
          <div className="relative mx-auto w-full max-w-sm">
            <div className="rotate-[1.2deg] rounded-t-md bg-paper px-6 pb-8 pt-6 text-[#262257] shadow-[0_30px_60px_-30px_rgba(20,20,60,0.6)] [clip-path:polygon(0_0,100%_0,100%_calc(100%-9px),96%_100%,92%_calc(100%-9px),88%_100%,84%_calc(100%-9px),80%_100%,76%_calc(100%-9px),72%_100%,68%_calc(100%-9px),64%_100%,60%_calc(100%-9px),56%_100%,52%_calc(100%-9px),48%_100%,44%_calc(100%-9px),40%_100%,36%_calc(100%-9px),32%_100%,28%_calc(100%-9px),24%_100%,20%_calc(100%-9px),16%_100%,12%_calc(100%-9px),8%_100%,4%_calc(100%-9px),0_100%)]">
              <p className="border-b-2 border-[#262257] pb-3 text-center font-brand text-3xl font-extrabold leading-none">Clock-In Pro</p>
              <dl className="mt-4 space-y-2 text-base [&>div]:flex [&>div]:justify-between [&>div]:gap-4">
                {billLines(plan, people).map(([what, pence]) => <div key={what}><dt>{what}</dt><dd className="tabular-nums">{pounds(pence, true)}</dd></div>)}
                <div><dt>Managers</dt><dd>Free</dd></div>
                <div><dt>Sites</dt><dd>As many as you like</dd></div>
                <div><dt>Your first month</dt><dd>Free</dd></div>
              </dl>
              <div className="mt-4 flex items-end justify-between border-t-2 border-[#262257] pt-3" aria-live="polite">
                <span className="font-semibold">{plan === "monthly" ? "Each month" : "Each year"}</span>
                <span className="font-brand text-[3.4rem] font-extrabold leading-[0.85] tabular-nums">{pounds(total, true)}</span>
              </div>
              {plan === "annual" && <p className="mt-3 text-center text-[15px] font-semibold text-[#0B7A55]">{pounds(12 * bill("monthly", people) - total)} less than paying monthly</p>}
            </div>
          </div>
        </div>
        <Button asChild size="lg" className="mt-12"><Link href={plan === "annual" ? "/signup?plan=annual" : "/signup"}>Start your free month</Link></Button>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="grid gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)]">
          <h2 className="font-brand text-5xl font-extrabold leading-[0.95]">What people ask</h2>
          <Questions items={QUESTIONS} />
        </div>
      </section>
    </MarketingLayout>
  );
}
