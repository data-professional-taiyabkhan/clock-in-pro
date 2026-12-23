import { useMutation } from "@tanstack/react-query";
import { DEMO } from "@shared/demo";
import { Avatar, LOOKS, type AvatarLook } from "@/components/landing/avatar";
import { MarketingLayout } from "@/components/layout/marketing-layout";
import { Button } from "@/components/ui/button";
import { openDemo, type DemoRole } from "@/lib/demo";
import { cleanError } from "@/lib/types";

const PARTS: { as: DemoRole; look: AvatarLook; title: string; text: string; button: string }[] = [
  { as: "manager", look: LOOKS.jane, title: `Be ${DEMO.manager}, who runs it`, text: "See who's in, who's late and who hasn't turned up. Move a shift, put a wrong time right, download the hours.", button: "Open the manager's side" },
  { as: "staff", look: LOOKS.amara, title: `Be ${DEMO.staff}, whose shift is about to start`, text: `Clock in with the PIN ${DEMO.pin}, take a break, come back and clock out. Then switch to ${DEMO.manager} and see what she sees.`, button: "Open Amara's side" },
];

/** A café anyone can look round, without an account. */
export default function DemoPage() {
  const open = useMutation({ mutationFn: openDemo });
  return (
    <MarketingLayout>
      <section className="mx-auto max-w-6xl px-4 pb-24 pt-12 sm:px-6 lg:pt-20">
        <h1 className="max-w-4xl text-balance font-brand text-[clamp(3rem,8vw,5.5rem)] font-extrabold leading-[0.9]">Look round a made-up café</h1>
        <p className="mt-6 max-w-2xl text-lg leading-relaxed text-muted-foreground">{DEMO.cafe} has six staff, two sites and four weeks of hours. It isn't real, but the app is. You don't need to sign up.</p>
        <div className="mt-12 grid gap-y-12 lg:grid-cols-2 lg:gap-x-16">
          {PARTS.map((p) => (
            <div key={p.as} className="flex flex-col border-t-2 border-foreground pt-7">
              <Avatar look={p.look} className="h-20 w-20" />
              <h2 className="mt-5 text-balance font-brand text-4xl font-extrabold leading-none">{p.title}</h2>
              <p className="mb-7 mt-3 max-w-md text-lg leading-relaxed text-muted-foreground">{p.text}</p>
              <Button size="lg" className="mt-auto w-full sm:w-auto sm:self-start" disabled={open.isPending} onClick={() => open.mutate(p.as)}>{open.isPending && open.variables === p.as ? "Opening the café" : p.button}</Button>
            </div>
          ))}
        </div>
        {open.isError && <p role="alert" className="mt-8 text-base font-semibold text-destructive">{cleanError(open.error)}</p>}
        <p className="mt-14 max-w-2xl text-base leading-relaxed text-muted-foreground">Nothing you do there reaches anyone, and your copy is deleted within a day. The face check is off in the demo, because the face would be yours. The film shows how it works.</p>
      </section>
    </MarketingLayout>
  );
}
