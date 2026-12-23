import { lazy, Suspense, useRef, type RefObject } from "react";
import { Link } from "wouter";
import { FileSpreadsheet, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MarketingLayout } from "@/components/layout/marketing-layout";
import { BrandMark } from "@/components/brand/logo";
import { Avatar, LOOKS, type AvatarLook } from "@/components/landing/avatar";
import { Film, type FilmHandle } from "@/components/landing/film";
import { StepClock } from "@/components/app/kit";
import { FLAT, PRICES, headline, inWords } from "@shared/price";
import { CHARGING, START } from "@/lib/billing";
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
    status: "Not here",
    tone: "missing",
    text: "Hasn't clocked in for her 09:00 shift. She's the first thing you see on your screen, so you know to give her a call.",
  },
  {
    time: "12:30",
    look: LOOKS.amara,
    who: "Amara",
    status: "On a break",
    tone: "neutral",
    text: "Starts her break with a tap and comes back with a look. You decide whether breaks are paid, and her hours add up either way.",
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

function Hero({ onFilm }: { onFilm: () => void }) {
  return (
    <section className="lp-sky relative overflow-hidden border-b border-border/60">
      <div className="relative z-10 mx-auto max-w-6xl px-4 pt-12 sm:px-6 lg:flex lg:min-h-[660px] lg:items-center lg:pt-0">
        <div className="max-w-xl pb-4 lg:max-w-[26rem] lg:pb-0">
          <h1 className="text-balance font-brand text-[clamp(3.5rem,10vw,6.75rem)] font-extrabold leading-[0.86] tracking-[-0.01em]">
            Know who's really in.
          </h1>
          <p className="mt-6 text-lg leading-relaxed text-muted-foreground sm:text-xl lg:max-w-[23.5rem]">
            Staff clock in on their own phone with a quick face check, from inside your shop's boundary. Late arrivals show up as they
            happen, and the hours are ready for payroll.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Button size="lg" asChild>
              <Link href="/signup">{START}</Link>
            </Button>
            <Button size="lg" variant="outline" asChild className="bg-background/70 backdrop-blur">
              <a href="#film" onClick={(e) => { e.preventDefault(); onFilm(); }}><Play className="fill-current" />Watch the film</a>
            </Button>
          </div>
          <p className="mt-5 text-sm text-muted-foreground">
            {CHARGING ? `${inWords("monthly")}, after the free month. Managers are free.` : "It's free while we get going. You don't need a card."}
          </p>
        </div>
      </div>
      <Suspense fallback={<div className="h-[100vw] max-h-[560px] lg:absolute lg:inset-0 lg:h-auto lg:max-h-none" />}>
        <TownScene className="h-[100vw] max-h-[560px] w-full lg:absolute lg:inset-0 lg:h-auto lg:max-h-none" />
      </Suspense>
    </section>
  );
}

function FilmSection({ film }: { film: RefObject<FilmHandle> }) {
  return (
    <section id="film" className="scroll-mt-16 bg-[#0E1330] px-4 py-16 text-white sm:px-6 lg:py-24 dark:bg-[#090D24]">
      <div className="mx-auto grid max-w-6xl items-center gap-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,9fr)] lg:gap-14">
        <div>
          <h2 className="font-brand text-5xl font-extrabold leading-[0.95] sm:text-6xl">Has anyone opened up?</h2>
          <p className="mt-5 max-w-md text-lg leading-relaxed text-white/75">
            Five past eight, and you're on the other side of town. A minute and a half on what your team do, what you see, and what happened when we tried to cheat it.
          </p>
          <Link href="/demo" className="mt-6 inline-block font-semibold underline decoration-[#3DDC97] decoration-2 underline-offset-4 hover:text-[#3DDC97]">Or click around a made-up café</Link>
        </div>
        <Film ref={film} />
      </div>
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

/** The real clock-in screen, with a drawn person in it: turn your head, and you're in. */
function PhoneFaceCheck() {
  return (
    <div className="relative mx-auto w-[270px] pb-14 sm:w-[300px]">
      <div className="overflow-hidden rounded-[2.9rem] border-[10px] border-[#19183D] bg-[#0E1330] px-5 pb-7 pt-9 text-center text-white shadow-[0_40px_80px_-40px_rgba(25,24,61,0.55)] dark:border-[#262E68]">
        <p className="font-brand text-[2.1rem] font-extrabold leading-none">Turn your head right</p>
        <p className="mt-1.5 text-[15px] text-white/75">A bit more</p>
        <div className="relative mx-auto mt-6 aspect-[0.78] w-[82%]">
          <div className="absolute inset-[3.4%] overflow-hidden rounded-[50%] bg-[#E3E1FF]">
            <Avatar look={LOOKS.amara} size={300} className="absolute left-1/2 top-[4%] h-[104%] w-auto max-w-none -translate-x-1/2" />
          </div>
          <svg viewBox="0 0 100 128" className="absolute inset-0 h-full w-full" aria-hidden="true">
            <ellipse cx="50" cy="64" rx="48" ry="62" fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="2" />
            <path d="M50 2 A48 62 0 0 1 50 126" fill="none" stroke="#3DDC97" strokeWidth="3" strokeLinecap="round" pathLength={100} strokeDasharray="64 100" />
          </svg>
          <svg viewBox="0 0 60 60" aria-hidden="true" className="absolute right-[4%] top-1/2 h-[22%] -translate-y-1/2 -scale-x-100">
            {[0, 1, 2].map((i) => <path key={i} opacity={1 - i * 0.28} d={`M${20 + i * 14} 14 L${8 + i * 14} 30 L${20 + i * 14} 46`} fill="none" stroke="#3DDC97" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />)}
          </svg>
        </div>
        <p className="mt-7 text-[15px] font-semibold text-white/90">Use your PIN instead</p>
      </div>
      <div className="absolute -right-3 bottom-0 flex items-center gap-4 rounded-3xl border border-border bg-card py-3.5 pl-4 pr-6 shadow-[0_24px_50px_-24px_rgba(20,20,60,0.6)] sm:-right-12">
        <StepClock done className="h-14 w-14" />
        <div>
          <p className="font-brand text-[2.5rem] font-extrabold leading-[0.85] tabular-nums">07:55</p>
          <p className="mt-1 text-[15px] font-semibold">You're in, Amara</p>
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
            No fobs, card readers or wall tablets to buy. Each person sets up once, on the spot, from a link you send or a code they scan. After
            that they look at their phone, turn their head, and they're in. Their pictures are checked on our own server, then thrown away.
          </p>
          <ul className="mt-8 max-w-xl space-y-4">
            {[
              "The face check is a choice. Anyone can use a PIN instead, and it counts just the same.",
              "Changed their mind? They can delete their face from their own settings, whenever they like.",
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
        <span className="truncate">hours_2026-12-21_to_2026-12-27.csv</span>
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
            Put in each person's usual week once, for example 08:00 to 16:00 Monday to Friday, and the rota fills itself from then on. Add a
            one-off shift or cancel a day when plans change.
          </p>
        </div>
        <TimeCard />
      </div>
    </section>
  );
}

function Pricing() {
  if (!CHARGING) return <FreeForNow />;
  return (
    <section className="px-4 pb-20 sm:px-6 lg:pb-28">
      <div className="mx-auto grid max-w-6xl gap-10 border-t border-border pt-14 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-end">
        <div>
          <p className="font-brand text-[clamp(5rem,14vw,9.5rem)] font-extrabold leading-[0.8] tracking-[-0.02em]">{headline().figure}</p>
          <p className="mt-4 text-xl font-semibold">{headline().line}</p>
        </div>
        <div className="max-w-xl text-lg leading-relaxed text-muted-foreground">
          <p>Managers are free, and your first month costs nothing. Paying once a year works out cheaper: {inWords("annual")}.</p>
          <p className="mt-4">
            {FLAT ? `People can come and go. The price only moves when more than ${PRICES.monthly.covers} of you clock in.` : "You only pay for staff who can clock in. When someone leaves, stop their account and they come off your bill the same day."}
          </p>
          <Link href="/pricing" className="mt-6 inline-block font-semibold text-foreground underline decoration-2 underline-offset-4 hover:text-primary">
            Work out your monthly cost
          </Link>
        </div>
      </div>
    </section>
  );
}

function FreeForNow() {
  return (
    <section className="px-4 pb-20 sm:px-6 lg:pb-28">
      <div className="mx-auto grid max-w-6xl gap-10 border-t border-border pt-14 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-end">
        <div>
          <p className="font-brand text-[clamp(5rem,14vw,9.5rem)] font-extrabold leading-[0.8] tracking-[-0.02em]">Free</p>
          <p className="mt-4 text-xl font-semibold">while we get going</p>
        </div>
        <div className="max-w-xl text-lg leading-relaxed text-muted-foreground">
          <p>Clock-In Pro is new, so for now it costs nothing. Add everyone who works for you, at every site you have. You don't need a card.</p>
          <p className="mt-4">If we start charging, we'll email you the price at least 30 days before. Nothing starts by itself.</p>
          <Link href="/pricing" className="mt-6 inline-block font-semibold text-foreground underline decoration-2 underline-offset-4 hover:text-primary">
            What happens later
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
              Add your shop, your team and their usual hours. They set themselves up on their own phones.{" "}
              {CHARGING ? "Cancel within the first month and you pay nothing." : "It's free, and you don't need a card."}
            </p>
          </div>
          <Button size="lg" asChild className="mt-8 shrink-0 bg-white text-[#19183D] hover:bg-white/90 lg:mt-0">
            <Link href="/signup">{START}</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}

export default function LandingPage() {
  const film = useRef<FilmHandle>(null);
  const watch = () => {
    // Play first: phones only allow sound as part of the tap itself
    film.current?.play();
    document.getElementById("film")?.scrollIntoView({ block: "center" });
  };
  return (
    <MarketingLayout>
      <Hero onFilm={watch} />
      <FilmSection film={film} />
      <Morning />
      <FaceCheck />
      <Payroll />
      <Pricing />
      <FinalCta />
    </MarketingLayout>
  );
}
