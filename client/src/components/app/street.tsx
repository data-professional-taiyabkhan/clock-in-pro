import type { ReactNode } from "react";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { DEFAULT_COLOUR } from "@/lib/colour";
import { cn } from "@/lib/utils";
import { Shopfront } from "./shopfront";

interface StreetProps {
  /** What the sign over the door says. */
  name?: string;
  colour?: string;
  logoUrl?: string | null;
  /** The workplace's own photo, instead of the drawing. */
  photoUrl?: string | null;
  /** Our own pages show our name at the top. A workplace's page is theirs, so ours goes at the bottom. */
  theirs?: boolean;
  children: ReactNode;
}

/** Signed-out pages: a shop on the street on one side, the thing to do on the other. */
export function Street({ name = "Clock-In Pro", colour = DEFAULT_COLOUR, logoUrl, photoUrl, theirs, children }: StreetProps) {
  return (
    <div className="flex min-h-[100dvh] flex-col lg:grid lg:grid-cols-[minmax(0,11fr)_minmax(0,10fr)]">
      <div className={cn("relative overflow-hidden lg:sticky lg:top-0 lg:h-[100dvh]", !photoUrl && "lp-sky")}>
        {photoUrl ? (
          <img src={photoUrl} alt={name} className="h-[34dvh] w-full object-cover lg:h-full" />
        ) : (
          <>
            <Sky />
            <Houses className="h-[62%] lg:h-[46%]" />
            <div className="relative mx-auto flex h-full max-w-[300px] flex-col justify-end px-2 pb-3 pt-[4.5rem] sm:max-w-[360px] lg:max-w-[560px] lg:px-8 lg:pb-[7dvh]">
              <Shopfront name={name} colour={colour} logoUrl={logoUrl} />
            </div>
          </>
        )}
        <div className="absolute inset-x-0 top-0 flex h-16 items-center justify-between px-4 sm:px-6">
          {theirs ? <span /> : <Logo />}
          <ThemeToggle className={cn("lg:hidden", photoUrl && "bg-background/80")} />
        </div>
      </div>

      <div className="relative flex flex-1 flex-col px-5 pb-8 pt-7 sm:px-8 lg:min-h-[100dvh] lg:pt-20">
        <ThemeToggle className="absolute right-4 top-4 hidden lg:inline-flex" />
        <main className="mx-auto flex w-full max-w-md flex-1 flex-col lg:justify-center">{children}</main>
        {theirs && (
          <footer className="mx-auto mt-10 flex w-full max-w-md items-center justify-between gap-4 text-sm text-muted-foreground">
            <Logo size="sm" className="opacity-80" />
            <a href="/privacy" className="underline underline-offset-4 hover:text-foreground">Privacy</a>
          </footer>
        )}
      </div>
    </div>
  );
}

/** A few clouds by day, the moon by night. */
const Sky = () => (
  <svg viewBox="0 0 600 300" preserveAspectRatio="xMidYMin slice" aria-hidden className="absolute inset-0 h-full w-full">
    <g className="fill-white dark:hidden" opacity="0.85">
      <path d="M70 128 a15 15 0 0 1 3 -29 a23 23 0 0 1 43 -9 a18 18 0 0 1 29 12 a13 13 0 0 1 1 26 Z" />
      <path d="M438 84 a12 12 0 0 1 2 -24 a19 19 0 0 1 36 -7 a15 15 0 0 1 24 10 a10.500 10.500 0 0 1 1 21 Z" opacity="0.8" />
      <path d="M300 40 a8 8 0 0 1 1 -16 a13 13 0 0 1 24 -4 a10 10 0 0 1 16 7 a7 7 0 0 1 1 13 Z" opacity="0.6" />
    </g>
    <path d="M470 42 a26 26 0 1 0 26 34 a21 21 0 0 1 -26 -34 Z" className="hidden fill-[#FFE9B0] dark:block" />
  </svg>
);

const WINDOWS = [[26, 122], [76, 122], [26, 164], [76, 164], [156, 100], [208, 100], [156, 146], [208, 146], [664, 108], [714, 108], [664, 154], [714, 154], [796, 130], [848, 130]];

/** The rest of the street, faint in the background. `long` repeats it, for a strip that runs right across the page. */
export const Houses = ({ className, long }: { className?: string; long?: boolean }) => {
  const width = long ? 2700 : 900;
  return (
    <svg viewBox={`0 0 ${width} 260`} preserveAspectRatio="xMidYMax slice" aria-hidden className={cn("pointer-events-none absolute inset-x-0 bottom-0 w-full", className)}>
      {(long ? [0, 900, 1800] : [0]).map((x) => (
        <g key={x} transform={`translate(${x} 0)`}>
          <path d="M0 210 V104 L62 66 L124 104 V210 Z M136 210 V80 H252 V210 Z M640 210 V92 L700 52 L760 92 V210 Z M772 210 V112 H888 V210 Z M264 210 V120 H628 V210 Z" className="fill-[#D5DFF3] dark:fill-[#161C48]" />
          <g className="fill-[#EEF3FC] dark:fill-[#F5C76B]" opacity="0.75">
            {WINDOWS.map(([wx, wy], i) => <rect key={i} x={wx} y={wy} width="22" height="26" rx="2" className={(i + x / 900) % 3 === 1 ? "dark:fill-[#0E1330]" : undefined} />)}
          </g>
        </g>
      ))}
      <rect y="208" width={width} height="60" className="fill-[#C9D6EF] dark:fill-[#10163C]" />
      <rect y="208" width={width} height="5" className="fill-[#B5C5E6] dark:fill-[#222A62]" />
    </svg>
  );
};

export const StreetTitle = ({ children, text }: { children: ReactNode; text?: ReactNode }) => (
  <div>
    <h1 className="text-balance font-brand text-[clamp(2.75rem,11vw,4rem)] font-extrabold leading-[0.94]">{children}</h1>
    {text && <p className="mt-3 text-lg leading-relaxed text-muted-foreground">{text}</p>}
  </div>
);

/** What went wrong, where people are already looking: right above the button they just pressed. */
export const Trouble = ({ children }: { children?: ReactNode }) =>
  children ? <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/[0.07] px-4 py-3 text-[15px] font-medium leading-snug text-destructive">{children}</p> : null;

export const TextLink = "font-semibold underline decoration-2 underline-offset-4 hover:text-primary";
