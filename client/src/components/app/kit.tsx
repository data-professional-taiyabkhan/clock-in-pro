import { useId, type ComponentProps, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { fieldStyle } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/** Each person keeps their own colour everywhere. */
const COLOURS = [
  ["#E3E1FF", "#2F2A8C"],
  ["#D2F4E4", "#0B5C40"],
  ["#FBDCE7", "#8E1F4A"],
  ["#D3EEF5", "#0A5568"],
  ["#FCE8C8", "#7F4306"],
  ["#ECE1FF", "#5423A0"],
  ["#DCEBC9", "#3D5C12"],
  ["#FFDDD2", "#8A2F12"],
] as const;

export function Person({ name, id, className }: { name: string; id: number; className?: string }) {
  const parts = name.trim().split(/\s+/);
  const letters = `${parts[0]?.[0] ?? ""}${parts.length > 1 ? parts[parts.length - 1][0] : ""}`.toUpperCase() || "?";
  const [bg, ink] = COLOURS[id % COLOURS.length];
  return (
    <span aria-hidden className={cn("inline-grid h-11 w-11 shrink-0 place-items-center rounded-full font-brand text-lg font-extrabold leading-none", className)} style={{ background: bg, color: ink }}>
      {letters}
    </span>
  );
}

export type Tone = "good" | "late" | "missing" | "waiting" | "quiet";
const toneStyle: Record<Tone, string> = {
  good: "border-success/45 text-success",
  late: "border-warning/50 text-warning",
  missing: "border-destructive/45 text-destructive",
  waiting: "border-info/45 text-info",
  quiet: "border-border text-muted-foreground",
};
export const Status = ({ tone, children, className }: { tone: Tone; children: ReactNode; className?: string }) => (
  <span className={cn("inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[13px] font-semibold leading-snug", toneStyle[tone], className)}>{children}</span>
);

/** The top of a page: what's going on, said in a sentence, and the one or two things you'd do here. */
export function PageHead({ title, text, children, className }: { title: ReactNode; text?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="min-w-0">
        <h1 className="text-balance font-brand text-[clamp(2.75rem,7vw,4.25rem)] font-extrabold leading-[0.92]">{title}</h1>
        {text && <p className="mt-3 max-w-2xl text-[17px] leading-relaxed text-muted-foreground">{text}</p>}
      </div>
      {children && <div className="flex shrink-0 flex-wrap gap-2.5">{children}</div>}
    </div>
  );
}

export const SectionTitle = ({ children, className }: { children: ReactNode; className?: string }) => (
  <h2 className={cn("font-brand text-[1.9rem] font-extrabold leading-none", className)}>{children}</h2>
);

export function Field({ label, hint, error, children, className }: { label: ReactNode; hint?: ReactNode; error?: string; children: (id: string, invalid: boolean) => ReactNode; className?: string }) {
  const id = useId();
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      {children(id, !!error)}
      {error ? <p role="alert" className="text-[15px] font-medium text-destructive">{error}</p> : hint && <p className="text-sm leading-snug text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** The phone's own picker, which is easier with a thumb than anything we could draw. */
export const Pick = ({ className, children, ...props }: ComponentProps<"select">) => (
  <span className={cn("relative block", className)}>
    <select {...props} className={cn(fieldStyle, "h-12 appearance-none pr-10")}>{children}</select>
    <ChevronDown aria-hidden className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
  </span>
);

/** A short row of choices where exactly one is on. */
export function Choices<T extends string>({ label, options, value, onChange, className }: { label: string; options: { value: T; label: ReactNode }[]; value: T; onChange: (v: T) => void; className?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("-mx-1 flex gap-1 overflow-x-auto px-1 py-1 [scrollbar-width:none]", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            "h-11 shrink-0 rounded-xl px-4 text-[15px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            o.value === value ? "bg-foreground text-background" : "text-muted-foreground hover:bg-accent hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Nothing here yet: say what would be here, and how to get it. */
export const Nothing = ({ title, text, children, className }: { title: string; text?: ReactNode; children?: ReactNode; className?: string }) => (
  <div className={cn("rounded-3xl border border-dashed border-input px-6 py-10 sm:px-10", className)}>
    <p className="font-brand text-[1.9rem] font-extrabold leading-none">{title}</p>
    {text && <p className="mt-2.5 max-w-prose text-base leading-relaxed text-muted-foreground">{text}</p>}
    {children && <div className="mt-5 flex flex-wrap gap-2.5">{children}</div>}
  </div>
);

/** Something someone should know before they carry on. */
export function Notice({ tone = "late", children, action, className }: { tone?: "late" | "missing" | "good"; children: ReactNode; action?: ReactNode; className?: string }) {
  const bar = { late: "border-l-warning", missing: "border-l-destructive", good: "border-l-success" }[tone];
  return (
    <div role="status" className={cn("flex flex-col gap-3 rounded-r-2xl rounded-l-md border border-l-[5px] border-border bg-card px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-6", bar, className)}>
      <p className="text-[15px] leading-relaxed">{children}</p>
      {action && <div className="flex shrink-0 gap-2">{action}</div>}
    </div>
  );
}

/** The logo's clock. Its hands make a tick once the thing is done. */
export function StepClock({ done, className }: { done: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 40 40" aria-hidden className={cn("h-9 w-9 shrink-0", className)}>
      <circle cx="20" cy="20" r="17" className={done ? "fill-[#3DDC97]" : "fill-transparent stroke-input"} strokeWidth="2.5" strokeDasharray={done ? undefined : "4 4"} />
      {done ? (
        <path d="M13 19.5 L18.5 25 L28 13.5" fill="none" stroke="#0E1330" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      ) : (
        <path d="M20 11.5 V20 L26 23.5" fill="none" className="stroke-muted-foreground" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  );
}
