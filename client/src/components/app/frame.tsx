import type { ReactNode } from "react";
import { Link, useLocation } from "wouter";
import type { LucideIcon } from "lucide-react";
import { BrandMark } from "@/components/brand/logo";
import { cn } from "@/lib/utils";

export interface Tab {
  href: string;
  label: string;
  icon: LucideIcon;
}

/** The boundary ring from the logo marks where you are. */
const Here = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 60 14" preserveAspectRatio="none" aria-hidden className={cn("pointer-events-none absolute text-fence", className)}>
    <ellipse className="draw" cx="30" cy="7" rx="28.5" ry="5.4" fill="none" stroke="currentColor" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
  </svg>
);

const isAt = (href: string, location: string) => (href === "/" ? location === "/" || location === "/login" : location.startsWith(href));

interface FrameProps {
  tabs: Tab[];
  /** The workplace's logo or name. */
  title: ReactNode;
  right?: ReactNode;
  /** Above the header, all the way across. */
  strip?: ReactNode;
  /** A line above everything, such as billing news. */
  banner?: ReactNode;
  narrow?: boolean;
  children: ReactNode;
}

/** Sections along the top on a computer, along the bottom on a phone where thumbs are. */
export function Frame({ tabs, title, right, strip, banner, narrow, children }: FrameProps) {
  const [location] = useLocation();
  const tab = tabs.find((t) => isAt(t.href, location))?.href;
  const width = narrow ? "max-w-3xl" : "max-w-[1240px]";
  return (
    <div className="flex min-h-[100dvh] flex-col">
      {strip}
      <header className="relative z-40 md:sticky md:top-0 md:border-b md:border-border md:bg-background">
        <div className={cn("mx-auto flex h-16 items-center gap-6 px-4 sm:px-6", width)}>
          <div className="flex min-w-0 flex-1 items-center md:flex-none">{title}</div>
          <nav aria-label="Sections" className="hidden flex-1 items-center gap-1 md:flex">
            {tabs.map((t) => {
              const here = isAt(t.href, location);
              return (
                <Link
                  key={t.href}
                  href={t.href}
                  aria-current={here ? "page" : undefined}
                  className={cn(
                    "relative rounded-lg px-3 py-2 font-brand text-[1.35rem] font-bold leading-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    here ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {t.label}
                  {here && <Here className="-bottom-1.5 left-1 h-3 w-[calc(100%-0.5rem)]" />}
                </Link>
              );
            })}
          </nav>
          {right && <div className="flex shrink-0 items-center gap-1">{right}</div>}
        </div>
      </header>

      {banner && <div className={cn("mx-auto w-full px-4 pt-1 sm:px-6 md:pt-5", width)}>{banner}</div>}
      <main className={cn("mx-auto flex w-full flex-1 flex-col px-4 pb-[calc(5.75rem+env(safe-area-inset-bottom))] pt-3 sm:px-6 md:pb-16 md:pt-10", width)}>
        <div key={tab} className="tab-in flex flex-1 flex-col">{children}</div>
      </main>

      <nav aria-label="Sections" className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] md:hidden">
        <div className="mx-auto flex max-w-lg">
          {tabs.map((t) => {
            const here = isAt(t.href, location);
            return (
              <Link
                key={t.href}
                href={t.href}
                aria-current={here ? "page" : undefined}
                className={cn("relative flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[13px] font-semibold", here ? "text-foreground" : "text-muted-foreground")}
              >
                <span className="relative">
                  <t.icon className="h-6 w-6" strokeWidth={here ? 2.4 : 2} />
                  {here && <Here className="-bottom-1 -left-3 h-2.5 w-12" />}
                </span>
                {t.label}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export function WorkplaceName({ org }: { org?: { name: string; logoUrl: string | null } }) {
  return (
    <Link href="/" className="flex min-w-0 items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      {org?.logoUrl ? (
        <img src={org.logoUrl} alt={org.name} className="h-10 max-w-[150px] rounded-md object-contain dark:bg-white dark:p-1" />
      ) : (
        <>
          <BrandMark className="h-9 w-9 shrink-0" />
          <span className="one-line font-brand text-2xl font-extrabold leading-none">{org?.name ?? "Clock-In Pro"}</span>
        </>
      )}
    </Link>
  );
}

/** While a page is on its way. It only shows if the wait is long enough to notice. */
export const Waiting = () => (
  <div className="grid min-h-[100dvh] place-items-center" role="status" aria-label="Loading">
    <BrandMark className="skeleton h-14 w-14" />
  </div>
);
