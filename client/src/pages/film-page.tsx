import { Link } from "wouter";
import { COMPANY } from "@shared/company";
import { Button } from "@/components/ui/button";
import { MarketingLayout } from "@/components/layout/marketing-layout";
import { Film } from "@/components/landing/film";
import { START } from "@/lib/billing";

/** The film on its own, for links in emails and messages. */
export default function FilmPage() {
  return (
    <MarketingLayout>
      <section className="mx-auto max-w-6xl px-4 pb-20 pt-10 sm:px-6 lg:pt-14">
        <h1 className="max-w-4xl text-balance font-brand text-[clamp(2.75rem,7vw,5rem)] font-extrabold leading-[0.92]">It's five past eight. Has anyone opened up?</h1>
        <Film className="mt-8" />
        <div className="mt-10 flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
          <p className="max-w-2xl text-lg leading-relaxed text-muted-foreground">Everything on the phone and the laptop in the film is the real app. You can click around a made-up café without signing up, or start with your own team.</p>
          <div className="flex shrink-0 flex-col gap-3 sm:flex-row">
            <Button size="lg" asChild><Link href="/demo">Try the demo café</Link></Button>
            <Button size="lg" variant="outline" asChild><Link href="/signup">{START}</Link></Button>
          </div>
        </div>
        <p className="mt-10 text-base text-muted-foreground">Questions? Write to <a href={`mailto:${COMPANY.email}`} className="font-semibold text-foreground underline underline-offset-4">{COMPANY.email}</a>.</p>
      </section>
    </MarketingLayout>
  );
}
