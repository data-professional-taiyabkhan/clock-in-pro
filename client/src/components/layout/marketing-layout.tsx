import { useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { Menu, X } from "lucide-react";
import { COMPANY } from "@shared/company";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Houses } from "@/components/app/street";
import { CHARGING } from "@/lib/billing";
import { useUser } from "@/lib/session";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/#a-morning", label: "How it works" },
  { href: "/demo", label: "Demo" },
  { href: "/pricing", label: "Pricing" },
  { href: "/security", label: "Security" },
];

export function MarketingNav() {
  const [open, setOpen] = useState(false);
  const [location] = useLocation();
  const { data: user } = useUser();
  const start = user ? { href: "/", label: "Open the app" } : { href: "/signup", label: CHARGING ? "Start free month" : "Start for free" };

  return (
    <header className="sticky top-0 z-50 border-b border-border bg-background/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:px-6 lg:gap-6">
        <Logo />
        <nav aria-label="Main" className="hidden flex-1 items-center gap-1 md:flex">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} aria-current={location === l.href ? "page" : undefined} className={cn("whitespace-nowrap rounded-lg px-2 py-2 text-[15px] font-medium hover:text-foreground lg:px-3", location === l.href ? "text-foreground" : "text-muted-foreground")}>
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-1.5">
          <ThemeToggle />
          {!user && <Button variant="ghost" asChild className="hidden px-2.5 md:inline-flex lg:px-5"><Link href="/login">Sign in</Link></Button>}
          <Button asChild className="hidden md:inline-flex"><Link href={start.href}>{start.label}</Link></Button>
          <Button variant="ghost" size="icon" className="md:hidden" aria-label={open ? "Close the menu" : "Open the menu"} aria-expanded={open} onClick={() => setOpen((o) => !o)}>{open ? <X /> : <Menu />}</Button>
        </div>
      </div>
      {open && (
        <nav aria-label="Main" className="border-t border-border px-4 pb-5 pt-2 md:hidden" onClick={() => setOpen(false)}>
          {[...LINKS, ...(user ? [] : [{ href: "/login", label: "Sign in" }])].map((l) => (
            <Link key={l.href} href={l.href} className="block border-b border-border py-3.5 font-brand text-2xl font-bold leading-none">{l.label}</Link>
          ))}
          <Button asChild size="lg" className="mt-5 w-full"><Link href={start.href}>{start.label}</Link></Button>
        </nav>
      )}
    </header>
  );
}

export function MarketingFooter() {
  return (
    <footer className="relative overflow-hidden border-t border-border">
      <Houses long className="h-36 opacity-70" />
      <div className="relative mx-auto max-w-6xl px-4 pb-40 pt-12 sm:px-6">
        <div className="flex flex-col gap-8 md:flex-row md:items-start md:justify-between">
          <div>
            <Logo />
            <p className="mt-3 max-w-xs text-base leading-relaxed text-muted-foreground">The time clock on your team's phones.</p>
          </div>
          <nav aria-label="Footer" className="grid grid-cols-2 gap-x-14 gap-y-3 text-[15px] sm:grid-cols-3 [&_a:hover]:text-foreground [&_a]:text-muted-foreground">
            <Link href="/#a-morning">How it works</Link>
            <Link href="/film">The film</Link>
            <Link href="/demo">Demo</Link>
            <Link href="/pricing">Pricing</Link>
            <Link href="/security">Security</Link>
            <Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link>
            <a href={`mailto:${COMPANY.email}`}>Contact</a>
          </nav>
        </div>
        <p className="mt-12 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Clock-In Pro is made by {COMPANY.name}, registered in England and Wales, company number {COMPANY.number}. Registered office: {COMPANY.office}.
        </p>
      </div>
    </footer>
  );
}

export function MarketingLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-[100dvh] flex-col">
      <MarketingNav />
      <main className="flex-1">{children}</main>
      <MarketingFooter />
    </div>
  );
}

/** A page people read from top to bottom: a big title, then plain sections with links to each. */
export function Reading({ title, intro, sections }: { title: string; intro: ReactNode; sections: { id: string; title: string; body: ReactNode }[] }) {
  return (
    <MarketingLayout>
      <div className="mx-auto max-w-6xl px-4 pb-20 pt-14 sm:px-6 lg:pt-20">
        <h1 className="max-w-4xl text-balance font-brand text-[clamp(3.25rem,9vw,6rem)] font-extrabold leading-[0.9]">{title}</h1>
        <div className="mt-6 max-w-2xl text-lg leading-relaxed text-muted-foreground">{intro}</div>
        <div className="mt-14 grid gap-x-14 gap-y-10 lg:grid-cols-[230px_minmax(0,1fr)]">
          <nav aria-label="On this page" className="hidden lg:block">
            <ul className="sticky top-24 space-y-2.5 text-[15px]">
              {sections.map((s) => <li key={s.id}><a href={`#${s.id}`} className="text-muted-foreground hover:text-foreground">{s.title}</a></li>)}
            </ul>
          </nav>
          <div className="min-w-0">
            {sections.map((s) => (
              <section key={s.id} id={s.id} className="scroll-mt-24 border-t border-border py-9 first:border-t-2 first:border-foreground">
                <h2 className="font-brand text-[2.1rem] font-extrabold leading-none">{s.title}</h2>
                <div className="mt-4 max-w-2xl space-y-4 text-[17px] leading-relaxed [&_a]:font-medium [&_a]:underline [&_a]:underline-offset-4 [&_li]:pl-1.5 [&_ol]:list-decimal [&_ol]:space-y-2 [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5 [&_ul]:marker:text-fence">{s.body}</div>
              </section>
            ))}
          </div>
        </div>
      </div>
    </MarketingLayout>
  );
}

/** Questions that open one at a time, with nothing to load. */
export const Questions = ({ items }: { items: { q: string; a: ReactNode }[] }) => (
  <div className="border-t-2 border-foreground">
    {items.map((f) => (
      <details key={f.q} className="group border-b border-border">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-lg font-semibold leading-snug focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          {f.q}
          <span aria-hidden className="relative h-4 w-4 shrink-0 before:absolute before:inset-x-0 before:top-[7px] before:h-0.5 before:bg-current after:absolute after:inset-y-0 after:left-[7px] after:w-0.5 after:bg-current group-open:after:hidden" />
        </summary>
        <div className="max-w-2xl pb-6 text-[17px] leading-relaxed text-muted-foreground">{f.a}</div>
      </details>
    ))}
  </div>
);
