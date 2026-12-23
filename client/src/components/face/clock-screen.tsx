import { useEffect, type ButtonHTMLAttributes, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { hhmm } from "@/lib/format";
import { isIPhone } from "@/lib/geo";
import { cn } from "@/lib/utils";

/** Clocking in fills the screen, day or night, so there's nothing to scroll to and nothing else to tap. */
export function ClockScreen({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = before; window.removeEventListener("keydown", onKey); };
  }, [onClose]);

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={label} className="fixed inset-0 z-[120] flex flex-col overflow-y-auto bg-[#0E1330] text-white" style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}>
      <div className="flex h-14 shrink-0 items-center justify-end px-3">
        <button type="button" onClick={onClose} aria-label="Close" className="grid h-11 w-11 place-items-center rounded-full text-white/70 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#3DDC97]">
          <X className="h-6 w-6" />
        </button>
      </div>
      {children}
    </div>,
    document.body,
  );
}

export function BigButton({ quiet, className, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { quiet?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        "h-14 w-full select-none rounded-2xl text-lg font-semibold transition-transform active:scale-[0.98] disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
        quiet ? "bg-white/10 text-white hover:bg-white/15" : "bg-[#3DDC97] text-[#0E1330] hover:bg-[#5BE6AB]",
        className,
      )}
    />
  );
}

/** Something stopped it: what, and what to do about it. */
export const Stopped = ({ title, text, children }: { title: string; text: string; children: ReactNode }) => (
  <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-6 pb-16">
    <h2 className="text-balance font-brand text-[42px] font-extrabold leading-[1.02]">{title}</h2>
    <p className="mt-3 text-lg leading-relaxed text-white/80">{text}</p>
    <div className="mt-7 flex flex-col gap-3">{children}</div>
  </div>
);

/** Why someone couldn't clock in, whichever way they tried. */
export const WHY_NOT: Record<string, string> = {
  off_site: "You're not at work yet",
  needs_location: "We need your location",
  vague: "Your phone isn't sure where you are",
  already_in: "You're already clocked in",
};
/** The two that are nearly always a setting on the phone. */
export const howToFix = (code: string) =>
  !isIPhone() ? "" : code === "vague" ? " On an iPhone: Settings, Privacy & Security, Location Services, Safari Websites, then turn on Precise Location." : code === "needs_location" ? " On an iPhone: Settings, Privacy & Security, Location Services, Safari Websites, then While Using the App." : "";

/** "You're in, Amara", or back from a break. */
export const arrived = (name?: string, back?: boolean) => `${back ? "Welcome back" : "You're in"}${name ? `, ${name}` : ""}`;

/** The logo's clock: its hands swing round to make the tick. */
export function Done({ at, title, note }: { at?: string; title: string; note?: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 pb-20 text-center" role="status">
      <svg viewBox="0 0 120 120" className="h-40 w-40" aria-hidden="true">
        <circle className="fc-pop" cx="60" cy="60" r="52" fill="#3DDC97" />
        {[0, 90, 180, 270].map((a) => <circle key={a} cx="60" cy="16" r="3.4" fill="#0E1330" transform={`rotate(${a} 60 60)`} />)}
        <g stroke="#0E1330" strokeWidth="10" strokeLinecap="round">
          <line className="fc-hand-short" x1="60" y1="66" x2="60" y2="44" />
          <line className="fc-hand-long" x1="60" y1="66" x2="60" y2="30" />
        </g>
      </svg>
      {at ? (
        <>
          <p className="mt-6 font-brand text-[88px] font-extrabold leading-[0.9] tabular-nums">{hhmm(at)}</p>
          <h2 className="mt-3 text-2xl font-semibold">{title}</h2>
        </>
      ) : (
        <h2 className="mt-7 text-balance font-brand text-[46px] font-extrabold leading-[1.02]">{title}</h2>
      )}
      {note && <p className="mt-2 text-lg text-white/75">{note}</p>}
    </div>
  );
}
