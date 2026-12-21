import { lazy, Suspense } from "react";
import { Link } from "wouter";
import { FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MarketingLayout } from "@/components/layout/marketing-layout";
import { BrandMark } from "@/components/brand/logo";
import { Avatar, LOOKS, type AvatarLook } from "@/components/landing/avatar";
import { cn } from "@/lib/utils";

// three.js only loads on this page, after the headline has painted
const TownScene = lazy(() => import("@/components/landing/town-scene"));

type Tone = "ok" | "refused" | "late" | "missing" | "neutral";

const MORNING: { time: string; look: AvatarLook; who: string; status: string; tone: Tone; text: string }[] = [
  {
    time: "07:55",
    look: LOOKS.amara,
    who: "Amara",
    status: "On time",
    tone: "ok",
    text: "Clocks in by looking at her phone. Her face matches and she's inside the café's boundary, so it counts.",
  },
  {
    time: "08:00",
    look: LOOKS.ben,
    who: "Ben",
    status: "Not on site",
    tone: "refused",
    text: "Tries from the bus stop down the road. He's outside the boundary, so his phone tells him he isn't at work yet.",
  },
  {
    time: "08:07",
    look: LOOKS.ben,
    who: "Ben",
    status: "7 minutes late",
    tone: "late",
    text: "Clocks in at the counter. Your dashboard marks him late, because he's past the 5-minute grace period you chose.",
  },
  {
    time: "09:05",
    look: LOOKS.sofia,
    who: "Sofia",
    status: "No-show",
    tone: "missing",
    text: "Hasn't clocked in for her 09:00 shift. She's listed as a no-show, so you know to give her a call.",
  },
  {
    time: "16:02",
    look: LOOKS.amara,
    who: "Amara",
    status: "Clocked out",
    tone: "neutral",
    text: "Clocks out with one tap. Her hours for the day are added up for you.",
  },
  {
    time: "Friday",
    look: LOOKS.you,
    who: "You",
    status: "Payroll",
    tone: "neutral",
    text: "Download the week's hours as a spreadsheet and send it to whoever runs your payroll.",
  },
];

const toneClass: Record<Tone, string> = {
  ok: "border-[hsl(var(--lp-fence)/0.4)] text-[hsl(var(--lp-fence))]",
  refused: "border-destructive/40 text-destructive",
  late: "border-[hsl(var(--lp-late)/0.45)] text-[hsl(var(--lp-late))]",
  missing: "border-destructive/40 text-destructive",
  neutral: "border-border text-muted-foreground",
};

function Hero() {
  return (
    <section className="lp-sky relative overflow-hidden border-b border-border/60">
      <div className="relative z-10 mx-auto max-w-6xl px-4 pt-12 sm:px-6 lg:flex lg:min-h-[660px] lg:items-center lg:pt-0">
        <div className="max-w-xl pb-4 lg:max-w-[26rem] lg:pb-0">
          <h1 className="text-balance font-brand text-[clamp(3.5rem,10vw,6.75rem)] font-extrabold leading-[0.86] tracking-[-0.01em]">
            Know who's really in.
          </h1>
          <p className="mt-6 text-lg leading-relaxed text-muted-foreground sm:text-xl">
            Staff clock in on their own phone with a quick face check, from inside your shop's boundary. Late arrivals show up as they
            happen, and the hours are ready for payroll.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Button size="lg" asChild className="h-12 bg-foreground px-6 text-base text-background hover:bg-foreground/90">
              <Link href="/signup">Start your free month</Link>
            </Button>
            <Button size="lg" variant="outline" asChild className="h-12 bg-background/60 px-6 text-base backdrop-blur">
              <a href="#a-morning">See a morning with it</a>
            </Button>
          </div>
          <p className="mt-5 text-sm text-muted-foreground">£3.50 per employee a month after the free month. Admin accounts are free.</p>
        </div>
      </div>
      <Suspense fallback={<div className="h-[100vw] max-h-[560px] lg:absolute lg:inset-0 lg:h-auto lg:max-h-none" />}>
        <TownScene className="h-[100vw] max-h-[560px] w-full lg:absolute lg:inset-0 lg:h-auto lg:max-h-none" />
      </Suspense>
    </section>
  );
}

function Morning() {
  return (
    <section id="a-morning" className="scroll-mt-20 px-4 py-20 sm:px-6 lg:py-28">
      <div className="mx-auto grid max-w-6xl gap-12 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-16">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <h2 className="font-brand text-5xl font-extrabold leading-[0.95] sm:text-6xl">One morning at the café</h2>
          <p className="mt-5 max-w-md text-lg leading-relaxed text-muted-foreground">
            The opening shift starts at 08:00. This is what Clock-In Pro does along the way, without you chasing anyone.
          </p>
        </div>
        <ol>
          {MORNING.map((item) => (
            <li
              key={`${item.time}-${item.who}`}
              className="grid grid-cols-[4.75rem_minmax(0,1fr)] gap-4 border-b border-dashed border-border py-6 first:pt-0 last:border-0 sm:grid-cols-[6.5rem_minmax(0,1fr)] sm:gap-6"
            >
              <span className="font-brand text-3xl font-extrabold leading-none tabular-nums sm:text-[2.6rem]">{item.time}</span>
              <div className="flex gap-4">
                <Avatar look={item.look} size={44} className="shrink-0" />
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-bold">{item.who}</span>
                    <span className={cn("rounded-full border px-2 py-0.5 text-xs font-semibold", toneClass[item.tone])}>{item.status}</span>
                  </p>
                  <p className="mt-1.5 leading-relaxed text-muted-foreground">{item.text}</p>
                </div>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

const JAW: [number, number][] = [
  [21.0, 29.7],
  [22.8, 34.7],
  [26.4, 38.4],
  [32, 40.1],
  [37.6, 38.4],
  [41.2, 34.7],
  [43.0, 29.7],
];
const FEATURES: [number, number][] = [
  [25.5, 24.6],
  [29.2, 24.0],
  [34.8, 24.0],
  [38.5, 24.6],
  [27.6, 28.4],
  [36.4, 28.4],
  [32, 29.6],
  [32, 31.7],
  [28.6, 33.4],
  [32, 35.0],
  [35.4, 33.4],
];

/** A phone mid clock-in: the face check marks out the face, then confirms the person is on site. */
function PhoneFaceCheck() {
  const line = (pts: [number, number][]) => pts.map(([x, y]) => `${x},${y}`).join(" ");
  return (
    <div className="relative mx-auto w-[270px] sm:w-[300px]">
      <div className="rounded-[2.9rem] border-[10px] border-[#19183D] bg-card shadow-[0_40px_80px_-40px_rgba(25,24,61,0.55)] dark:border-[#070A1C]">
        <div className="overflow-hidden rounded-[2.2rem]">
          <div className="flex items-center justify-between px-5 pb-2 pt-5 text-sm">
            <span className="font-bold">Riverside Café</span>
            <span className="text-muted-foreground">Clock in</span>
          </div>
          <div className="relative mx-auto my-3 h-[190px] w-[190px] sm:h-[210px] sm:w-[210px]">
            <Avatar look={LOOKS.amara} size={210} className="h-full w-full rounded-[2rem]" />
            <svg viewBox="0 0 64 64" className="absolute inset-0 h-full w-full" aria-hidden="true">
              <g fill="none" stroke="hsl(var(--lp-fence))" strokeWidth="0.35" strokeLinecap="round" strokeLinejoin="round" opacity="0.9">
                <polyline points={line(JAW)} />
                <polyline points={line(FEATURES.slice(0, 2))} />
                <polyline points={line(FEATURES.slice(2, 4))} />
                <polyline points={line([FEATURES[4], FEATURES[6], FEATURES[5]])} />
                <polyline points={line(FEATURES.slice(6, 8))} />
                <polyline points={line(FEATURES.slice(8, 11))} />
                <polyline points={line([JAW[0], FEATURES[0], FEATURES[4], FEATURES[8], JAW[2]])} />
                <polyline points={line([JAW[6], FEATURES[3], FEATURES[5], FEATURES[10], JAW[4]])} />
                <path d="M17 15v-3.5h3.5M47 15v-3.5h-3.5M17 41v3.5h3.5M47 41v3.5h-3.5" strokeWidth="0.9" />
              </g>
              <g fill="hsl(var(--lp-fence))">
                {[...JAW, ...FEATURES].map(([x, y]) => (
                  <circle key={`${x}-${y}`} cx={x} cy={y} r={0.55} />
                ))}
              </g>
            </svg>
          </div>
          <ul className="space-y-2 px-5 text-sm">
            <li className="flex items-center gap-2">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[hsl(var(--lp-fence))] text-[11px] font-bold text-white">✓</span>
              Face matched
            </li>
            <li className="flex items-center gap-2">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[hsl(var(--lp-fence))] text-[11px] font-bold text-white">✓</span>
              Inside the café's boundary
            </li>
          </ul>
          <div className="m-5 rounded-2xl bg-[hsl(var(--lp-fence))] px-4 py-3 text-center font-semibold text-white">Clocked in at 07:55</div>
        </div>
      </div>
    </div>
  );
}

function FaceCheck() {
  return (
    <section id="features" className="scroll-mt-20 bg-muted/50 px-4 py-20 sm:px-6 lg:py-28">
      <div className="mx-auto grid max-w-6xl items-center gap-14 lg:grid-cols-2">
        <div className="lg:order-2">
          <h2 className="font-brand text-5xl font-extrabold leading-[0.95] sm:text-6xl">Their phone is the time clock</h2>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted-foreground">
            No fobs, card readers or wall tablets to buy. Each person registers their face once, then clocks in by looking at their own
            phone. The face check runs in the browser and on Clock-In Pro's servers, never through a third-party face service.
          </p>
          <ul className="mt-8 max-w-xl space-y-4">
            {[
              "Face checks are opt-in. Staff give consent first and can use a PIN instead.",
              "Anyone can delete their face data from their own settings, whenever they like.",
              "Each site has a boundary you set, as tight as the shop floor or as wide as a car park.",
              "It works in the phone's web browser, so there's nothing to install.",
            ].map((text) => (
              <li key={text} className="flex gap-3 leading-relaxed">
                <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full border-2 border-[hsl(var(--lp-fence))]" />
                {text}
              </li>
            ))}
          </ul>
          <Link href="/security" className="mt-8 inline-block font-semibold underline decoration-2 underline-offset-4 hover:text-primary">
            How staff data is handled
          </Link>
        </div>
        <div className="lg:order-1">
          <PhoneFaceCheck />
        </div>
      </div>
    </section>
  );
}

const WEEK = [
  { day: "Mon", in: "07:55", out: "16:02", hours: "8.1" },
  { day: "Tue", in: "07:58", out: "16:00", hours: "8.0" },
  { day: "Wed", in: "08:07", out: "16:05", hours: "8.0" },
  { day: "Thu", in: "07:54", out: "16:01", hours: "8.1" },
  { day: "Fri", in: "07:59", out: "15:29", hours: "7.5" },
];

/** A paper time card, the way clocking in used to look, filled in by the app. */
function TimeCard() {
  return (
    <div className="relative mx-auto w-full max-w-md pb-10">
      <div className="relative rotate-[-1.5deg] rounded-md bg-[hsl(var(--lp-paper))] p-5 text-[#262257] shadow-[0_30px_60px_-30px_rgba(20,20,60,0.6)] sm:p-6">
        <div className="flex items-baseline justify-between gap-3 border-b-2 border-[#262257]/80 pb-2">
          <p className="font-brand text-3xl font-extrabold leading-none">Amara Okafor</p>
          <p className="text-right text-sm">Week of 21 December</p>
        </div>
        <table className="mt-3 w-full text-left">
          <thead>
            <tr className="text-xs text-[#262257]/70">
              <th className="py-1 font-semibold">Day</th>
              <th className="py-1 font-semibold">In</th>
              <th className="py-1 font-semibold">Out</th>
              <th className="py-1 text-right font-semibold">Hours</th>
            </tr>
          </thead>
          <tbody>
            {WEEK.map((row, i) => (
              <tr key={row.day} className="border-t border-dashed border-[#262257]/25">
                <td className="py-2 text-sm font-semibold">{row.day}</td>
                <td className="py-2">
                  <span className="inline-block font-brand text-xl font-bold text-[#3B34B0]" style={{ transform: `rotate(${(i % 2 ? 1 : -1) * 1.2}deg)` }}>
                    {row.in}
                  </span>
                  {row.day === "Wed" && <span className="ml-1 text-[11px] font-bold text-[#C2410C] sm:hidden">late</span>}
                </td>
                <td className="relative py-2">
                  <span className="inline-block font-brand text-xl font-bold text-[#3B34B0]" style={{ transform: `rotate(${(i % 2 ? -1 : 1) * 1}deg)` }}>
                    {row.out}
                  </span>
                  {row.day === "Wed" && (
                    <span className="absolute left-[4.2rem] top-1/2 hidden -translate-y-1/2 rotate-[-8deg] whitespace-nowrap rounded border-2 border-[#C2410C] px-1.5 font-brand text-base font-extrabold leading-tight text-[#C2410C] sm:inline-block">
                      7 minutes late
                    </span>
                  )}
                </td>
                <td className="py-2 text-right font-brand text-xl font-bold">{row.hours}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 flex justify-between border-t-2 border-[#262257]/80 pt-2 text-sm font-semibold">
          <span>Total</span>
          <span className="font-brand text-xl">39.7 hours</span>
        </p>
      </div>
      <div className="absolute bottom-0 left-2 flex max-w-[calc(100%-1rem)] items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-sm shadow-lg sm:left-6">
        <FileSpreadsheet className="h-4 w-4 shrink-0 text-[hsl(var(--lp-fence))]" />
        <span className="truncate">attendance_2026-12-21_to_2026-12-27.csv</span>
      </div>
    </div>
  );
}

function Payroll() {
  return (
    <section className="px-4 py-20 sm:px-6 lg:py-28">
      <div className="mx-auto grid max-w-6xl items-center gap-14 lg:grid-cols-2">
        <div>
          <h2 className="font-brand text-5xl font-extrabold leading-[0.95] sm:text-6xl">Hours you can hand straight to payroll</h2>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted-foreground">
            Every clock-in sits next to the shift it belongs to, with minutes late and minutes left early. Choose a week or a month and
            download a spreadsheet that opens in Excel or Google Sheets.
          </p>
          <p className="mt-4 max-w-xl text-lg leading-relaxed text-muted-foreground">
            Set each person's contract once, for example 08:00 to 16:00 Monday to Friday, and the rota fills itself every week. Add a
            one-off shift or cancel a day when plans change.
          </p>
        </div>
        <TimeCard />
      </div>
    </section>
  );
}

function Pricing() {
  return (
    <section className="px-4 pb-20 sm:px-6 lg:pb-28">
      <div className="mx-auto grid max-w-6xl gap-10 border-t border-border pt-14 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-end">
        <div>
          <p className="font-brand text-[clamp(5rem,14vw,9.5rem)] font-extrabold leading-[0.8] tracking-[-0.02em]">£3.50</p>
          <p className="mt-4 text-xl font-semibold">per employee, per month</p>
        </div>
        <div className="max-w-xl text-lg leading-relaxed text-muted-foreground">
          <p>Or £3.00 a month when you pay yearly. Admin accounts are free, and your first month costs nothing.</p>
          <p className="mt-4">
            You only pay for active staff. Deactivate someone who leaves and they come off your bill the same day.
          </p>
          <Link href="/pricing" className="mt-6 inline-block font-semibold text-foreground underline decoration-2 underline-offset-4 hover:text-primary">
            Work out your monthly cost
          </Link>
        </div>
      </div>
    </section>
  );
}

function FinalCta() {
  return (
    <section className="px-4 pb-24 sm:px-6">
      <div className="relative mx-auto max-w-6xl overflow-hidden rounded-[2rem] bg-[hsl(var(--lp-ink))] px-6 py-14 text-white sm:px-12 dark:text-[#0E1330]">
        <BrandMark tile={false} className="pointer-events-none absolute -right-10 -top-6 h-72 w-72 rotate-6 opacity-[0.12] sm:h-96 sm:w-96" />
        <div className="relative lg:flex lg:items-center lg:justify-between lg:gap-10">
          <div>
            <h2 className="font-brand text-5xl font-extrabold leading-[0.95] sm:text-6xl">Set it up before the next shift.</h2>
            <p className="mt-4 max-w-xl text-lg leading-relaxed opacity-85">
              Create your organisation, add your staff and send them your sign-in link. Cancel within the first month and you pay
              nothing.
            </p>
          </div>
          <Button size="lg" asChild className="mt-8 h-12 shrink-0 bg-white px-6 text-base text-[#19183D] hover:bg-white/90 lg:mt-0">
            <Link href="/signup">Start your free month</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}

export default function LandingPage() {
  return (
    <MarketingLayout>
      <Hero />
      <Morning />
      <FaceCheck />
      <Payroll />
      <Pricing />
      <FinalCta />
    </MarketingLayout>
  );
}
