import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { Check } from "lucide-react";
import type { BreakRule } from "@shared/attendance";
import { apiRequest } from "@/lib/queryClient";
import { refresh, signOut, type Org } from "@/lib/session";
import { cleanError, fullName, type SafeUser } from "@/lib/types";
import { billLines, headline, inWords, pounds, type Plan } from "@shared/price";
import { useBilling, useCheckout, usePortal } from "@/lib/billing";
import { colourOf, isHex, typeOn } from "@/lib/colour";
import { fileToResizedDataUrl } from "@/lib/image";
import { count, dateKeyOf, fullDate } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { PasswordRow, Row, ThemeRow } from "@/components/app/account";
import { Field, PageHead, Pick, SectionTitle, Notice } from "@/components/app/kit";
import { ShareLink } from "@/components/app/share-link";
import { Shopfront } from "@/components/app/shopfront";
import { Trouble } from "@/components/app/street";
import { cn } from "@/lib/utils";

export function SettingsPage({ user, org }: { user: SafeUser; org: Org }) {
  // Links such as /settings#billing land on their section
  useEffect(() => { const id = window.location.hash.slice(1); if (id) requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: "start" })); }, []);
  return (
    <>
      <PageHead title="Settings" />
      <div className="mt-10 space-y-16">
        <Part id="business" title="Your business"><Business org={org} /></Part>
        <Part id="face-check" title="Face check"><FaceCheck org={org} /></Part>
        <Part id="sign-in-page" title="Your staff's sign-in page" text="Staff open this to clock in. Make it look like yours."><SignInPage org={org} /></Part>
        <Part id="billing" title="Billing"><Billing /></Part>
        <Part id="you" title="You">
          <Row title={fullName(user)} text={user.email}><Button variant="outline" onClick={() => signOut()}>Sign out</Button></Row>
          <PasswordRow />
          <ThemeRow />
        </Part>
      </div>
    </>
  );
}

const Part = ({ id, title, text, children }: { id: string; title: string; text?: string; children: ReactNode }) => (
  <section id={id} className="grid scroll-mt-24 gap-x-12 gap-y-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,8fr)]">
    <div>
      <SectionTitle>{title}</SectionTitle>
      {text && <p className="mt-2 text-base leading-relaxed text-muted-foreground">{text}</p>}
    </div>
    <div className="min-w-0 border-t-2 border-foreground">{children}</div>
  </section>
);

function Business({ org }: { org: Org }) {
  const { toast } = useToast();
  const [name, setName] = useState(org.name);
  const [grace, setGrace] = useState(String(org.latenessGraceMinutes));
  const [zone, setZone] = useState(org.timezone);
  const [breaks, setBreaks] = useState<BreakRule>(org.breakRule);
  const changed = name.trim() !== org.name || Number(grace) !== org.latenessGraceMinutes || zone !== org.timezone || breaks !== org.breakRule;
  const save = useMutation({
    mutationFn: () => apiRequest("/api/organization/settings", { method: "PUT", body: { name: name.trim(), latenessGraceMinutes: Number(grace), timezone: zone, breakRule: breaks } }),
    onSuccess: () => { refresh("/api/organization", "/api/rota", "/api/attendance/all"); toast({ title: "Saved" }); },
  });
  const zones = Array.from(new Set([org.timezone, "Europe/London", "Europe/Dublin", "Europe/Jersey", "Europe/Guernsey", "Europe/Isle_of_Man", "Europe/Gibraltar"]));
  return (
    <form className="max-w-xl space-y-5 pt-6" onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(); }}>
      <Field label="Name">{(id) => <Input id={id} required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
      <Field label="When someone counts as late" hint="They're on time up to this point. After it, the minutes count from the start of the shift.">
        {(id) => (
          <Pick id={id} value={grace} onChange={(e) => setGrace(e.target.value)}>
            {Array.from(new Set([0, 3, 5, 10, 15, 20, 30, org.latenessGraceMinutes])).sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m === 0 ? "Straight away" : `More than ${count(m, "minute")} after the start`}</option>)}
          </Pick>
        )}
      </Field>
      <Field label="Breaks" hint="Staff start a break with one tap, and come back the same way they clock in. A change here counts from the next break.">
        {(id) => (
          <Pick id={id} value={breaks} onChange={(e) => setBreaks(e.target.value as BreakRule)}>
            <option value="unpaid">Not paid: the time comes off their hours</option>
            <option value="paid">Paid: their hours keep counting</option>
            <option value="off">We don't record breaks</option>
          </Pick>
        )}
      </Field>
      <Field label="Time zone">{(id) => <Pick id={id} value={zone} onChange={(e) => setZone(e.target.value)}>{zones.map((z) => <option key={z} value={z}>{z.split("/").pop()!.replace(/_/g, " ")}</option>)}</Pick>}</Field>
      <Trouble>{save.isError && cleanError(save.error)}</Trouble>
      <Button type="submit" className="h-12 px-8" disabled={!changed || save.isPending}>Save</Button>
    </form>
  );
}

function FaceCheck({ org }: { org: Org }) {
  const { toast } = useToast();
  const [asking, setAsking] = useState(false);
  const save = useMutation({
    mutationFn: (faceCheck: boolean) => apiRequest("/api/organization/settings", { method: "PUT", body: { faceCheck } }),
    onSuccess: (_r, on) => { setAsking(false); refresh("/api/organization", "/api/employees"); toast({ title: on ? "Your team can choose the face check" : "The face check is off, and every face is deleted" }); },
    onError: (e) => { setAsking(false); toast({ title: "That didn't save", description: cleanError(e), variant: "destructive" }); },
  });
  return (
    <>
      <Row
        title={org.faceCheck ? "On. Each person chooses between their face and a PIN" : "Off. Everyone uses a PIN"}
        text={<>UK law protects faces more than most data, so there are a few things to do before your team uses them. <Link href="/security#employers" className="font-semibold text-foreground underline underline-offset-4">What's yours to do</Link></>}
      >
        <Button variant="outline" disabled={save.isPending} onClick={() => (org.faceCheck ? setAsking(true) : save.mutate(true))}>{org.faceCheck ? "Turn it off" : "Turn it on"}</Button>
      </Row>
      <ConfirmDialog open={asking} onOpenChange={setAsking} title="Turn the face check off?" description="Every face that's been set up is deleted, and nobody can set one up. People without a PIN will be asked to choose one the next time they open the app." confirmLabel="Turn it off" cancelLabel="Keep it on" destructive pending={save.isPending} onConfirm={() => save.mutate(false)} />
    </>
  );
}

/** Paint for the awning. */
const COLOURS = ["#2A2580", "#0E6B5C", "#1D5FBF", "#0E7490", "#B5380B", "#B42342", "#9D2C73", "#6D3FC0", "#8A5A00", "#3F6212", "#1F2937"];

function SignInPage({ org }: { org: Org }) {
  const { toast } = useToast();
  const [form, setForm] = useState({ logoUrl: org.logoUrl, wallpaperUrl: org.wallpaperUrl, brandColor: colourOf(org), welcomeTitle: org.welcomeTitle ?? "", welcomeMessage: org.welcomeMessage ?? "" });
  const [busy, setBusy] = useState(false);
  const logo = useRef<HTMLInputElement>(null);
  const photo = useRef<HTMLInputElement>(null);
  const change = (more: Partial<typeof form>) => setForm((f) => ({ ...f, ...more }));
  const url = `${window.location.origin}/org/${org.slug}`;

  const save = useMutation({
    mutationFn: () => apiRequest("/api/organization/branding", { method: "PUT", body: { ...form, wallpaperPreset: null, welcomeTitle: form.welcomeTitle.trim() || null, welcomeMessage: form.welcomeMessage.trim() || null } }),
    onSuccess: () => { refresh("/api/organization", `/api/org/${org.slug}`); toast({ title: "Your sign-in page is updated" }); },
  });
  const take = async (what: "logoUrl" | "wallpaperUrl", file?: File) => {
    if (!file) return;
    setBusy(true);
    try {
      change({
        [what]: await (what === "logoUrl"
          ? fileToResizedDataUrl(file, { maxSize: 512, mime: file.type === "image/png" ? "image/png" : "image/webp", quality: 0.9, maxBytes: 600 * 1024 })
          : fileToResizedDataUrl(file, { maxSize: 1600, mime: "image/jpeg", quality: 0.8, maxBytes: 1800 * 1024 })),
      });
    } catch (e) {
      toast({ title: "We can't use that picture", description: cleanError(e), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };
  const changed = form.logoUrl !== org.logoUrl || form.wallpaperUrl !== org.wallpaperUrl || form.brandColor !== colourOf(org) || form.welcomeTitle.trim() !== (org.welcomeTitle ?? "") || form.welcomeMessage.trim() !== (org.welcomeMessage ?? "");

  return (
    <div className="grid gap-x-10 gap-y-8 pt-6 xl:grid-cols-[minmax(0,1fr)_330px]">
      <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <fieldset>
          <legend className="text-[15px] font-semibold">Your colour</legend>
          <div className="mt-2.5 flex flex-wrap gap-2.5">
            {COLOURS.map((c) => (
              <button key={c} type="button" aria-label={c} aria-pressed={form.brandColor.toLowerCase() === c.toLowerCase()} onClick={() => change({ brandColor: c })} className="grid h-11 w-11 place-items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background" style={{ background: c }}>
                {form.brandColor.toLowerCase() === c.toLowerCase() && <Check className="h-5 w-5 text-white" strokeWidth={3} />}
              </button>
            ))}
            <label className={cn("relative grid h-11 cursor-pointer place-items-center rounded-full border border-input px-4 text-[15px] font-semibold focus-within:ring-2 focus-within:ring-ring", !COLOURS.some((c) => c.toLowerCase() === form.brandColor.toLowerCase()) && "border-transparent")} style={!COLOURS.some((c) => c.toLowerCase() === form.brandColor.toLowerCase()) ? { background: form.brandColor, color: typeOn(form.brandColor) } : undefined}>
              Another colour
              <input type="color" className="absolute inset-0 cursor-pointer opacity-0" value={isHex(form.brandColor) ? form.brandColor : "#2A2580"} onChange={(e) => change({ brandColor: e.target.value })} />
            </label>
          </div>
        </fieldset>

        <div className="flex flex-wrap gap-x-10 gap-y-5">
          <Picture title="Your logo" hint="Goes on the sign, and on every screen your staff see." value={form.logoUrl} onPick={() => logo.current?.click()} onClear={() => change({ logoUrl: null })} busy={busy} />
          <Picture title="A photo of your place" hint="Instead of the drawing." value={form.wallpaperUrl} onPick={() => photo.current?.click()} onClear={() => change({ wallpaperUrl: null })} busy={busy} />
        </div>
        <input ref={logo} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { take("logoUrl", e.target.files?.[0]); e.target.value = ""; }} />
        <input ref={photo} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { take("wallpaperUrl", e.target.files?.[0]); e.target.value = ""; }} />

        <Field label="Heading">{(id) => <Input id={id} maxLength={80} placeholder={org.name} value={form.welcomeTitle} onChange={(e) => change({ welcomeTitle: e.target.value })} />}</Field>
        <Field label="A line for your staff">{(id) => <Input id={id} maxLength={240} placeholder="Sign in to clock in and see your shifts." value={form.welcomeMessage} onChange={(e) => change({ welcomeMessage: e.target.value })} />}</Field>
        <Trouble>{save.isError && cleanError(save.error)}</Trouble>
        <Button type="submit" className="h-12 px-8" disabled={!changed || busy || save.isPending}>{save.isPending ? "Saving" : "Save the page"}</Button>
      </form>

      <div aria-label="How it will look" className="mx-auto w-full max-w-[330px]">
        <div className="overflow-hidden rounded-[2rem] border-[7px] border-[#19183D] bg-background dark:border-[#070A1C]">
          {form.wallpaperUrl ? <img src={form.wallpaperUrl} alt="" className="h-44 w-full object-cover" /> : <div className="lp-sky px-9 pb-1 pt-7"><Shopfront name={org.name} colour={form.brandColor} logoUrl={form.logoUrl} /></div>}
          <div className="space-y-3 p-5">
            <p className="font-brand text-[1.9rem] font-extrabold leading-none">{form.welcomeTitle.trim() || org.name}</p>
            <p className="text-[15px] leading-snug text-muted-foreground">{form.welcomeMessage.trim() || "Sign in to clock in and see your shifts."}</p>
            <div className="h-9 rounded-xl border border-input bg-card" /><div className="h-9 rounded-xl border border-input bg-card" />
            <div className="grid h-11 place-items-center rounded-xl font-semibold" style={{ background: form.brandColor, color: typeOn(form.brandColor) }}>Sign in</div>
          </div>
        </div>
      </div>

      <div className="space-y-4 border-t border-border pt-7 xl:col-span-2">
        <ShareLink url={url} title={`${org.name} sign-in page`} scan={<><span className="block break-all font-semibold">{url.replace(/^https?:\/\//, "")}</span>Put it on the wall by the till or in the staff room, so nobody has to remember it.</>} message={`Clock in at ${org.name}:`} />
        <Button variant="outline" className="h-12" onClick={() => import("./poster").then((m) => m.openPoster(org, url))}>Print a poster for the wall</Button>
      </div>
    </div>
  );
}

const Picture = ({ title, hint, value, onPick, onClear, busy }: { title: string; hint: string; value: string | null; onPick: () => void; onClear: () => void; busy: boolean }) => (
  <div className="min-w-[13rem] flex-1">
    <p className="text-[15px] font-semibold">{title}</p>
    <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p>
    <div className="mt-2.5 flex items-center gap-2.5">
      {value && <img src={value} alt="" className="h-11 max-w-[110px] rounded-lg border border-border bg-white object-contain" />}
      <Button type="button" variant="outline" disabled={busy} onClick={onPick}>{value ? "Change" : "Choose a file"}</Button>
      {value && <Button type="button" variant="ghost" onClick={onClear}>Remove</Button>}
    </div>
  </div>
);

/** The card Stripe gives everyone to try things out with. */
const PretendCard = () => (
  <dl className="mt-5 grid max-w-xl grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1.5 rounded-2xl bg-secondary px-5 py-4 text-base [&>dt]:text-muted-foreground [&>dd]:font-semibold [&>dd]:tabular-nums">
    <dt>Card number</dt><dd>4242 4242 4242 4242</dd>
    <dt>Expiry</dt><dd>Any date that's still to come</dd>
    <dt>Security code</dt><dd>Any three digits</dd>
  </dl>
);

function Billing() {
  const { data: b } = useBilling();
  const checkout = useCheckout();
  const portal = usePortal();
  if (!b) return <Skeleton className="mt-6 h-48 w-full" />;
  const choices = (
    <div className="mt-5 grid max-w-xl gap-3 sm:grid-cols-2">
      {(["monthly", "annual"] as const).map((p) => (
        <button key={p} type="button" disabled={checkout.isPending} onClick={() => checkout.mutate({ priceType: p })} className="rounded-2xl border-2 border-border bg-card p-4 text-left hover:border-foreground disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="block text-base font-semibold">{p === "monthly" ? "Add a card, pay monthly" : "Add a card, pay yearly"}</span>
          <span className="mt-1.5 block font-brand text-3xl font-extrabold leading-none">{headline(p).figure}</span>
          <span className="mt-1 block text-[15px] text-muted-foreground">{headline(p).line}</span>
        </button>
      ))}
    </div>
  );
  if (b.practice && b.reason === "free") {
    return (
      <div className="pt-6">
        <p className="font-brand text-[2.4rem] font-extrabold leading-[1.02]">Practise paying</p>
        <p className="mt-2 max-w-xl text-[17px] leading-relaxed text-muted-foreground">This is our own workplace, so it's never charged and never stops. You can still do what a customer does: open the card page, pay, look at the invoice and cancel. It's Stripe's practice copy, so no money moves.</p>
        <PretendCard />
        {choices}
      </div>
    );
  }
  if (b.reason === "free") {
    return (
      <div className="pt-6">
        <p className="font-brand text-[2.4rem] font-extrabold leading-[1.02]">Free for now</p>
        <p className="mt-2 max-w-xl text-[17px] leading-relaxed text-muted-foreground">You're not paying anything, and we don't have a card for you. If we start charging, we'll email you at least 30 days before. Nothing is ever taken unless you add a card yourself.</p>
      </div>
    );
  }
  if (!b.stripeConfigured) return <p className="pt-6 text-base text-muted-foreground">Payments aren't switched on for this copy of Clock-In Pro.</p>;

  const plan: Plan = b.plan ?? "monthly";
  const yearly = plan === "annual";
  const amount = pounds(b.bill, true);
  const on = (iso: string | null) => (iso ? fullDate(dateKeyOf(iso)) : "");
  const trial = b.reason === "trial_no_card" || b.reason === "trial_with_card";
  const title =
    b.reason === "payment_failed" ? "Your last payment didn't go through"
      : trial ? (b.trialDaysRemaining <= 1 ? "Your free month ends today" : `${b.trialDaysRemaining} days left of your free month`)
      : b.cancelAtPeriodEnd ? `Finishes on ${on(b.currentPeriodEnd)}`
      : !b.bill ? "Nothing to pay yet"
      : `${amount} on ${on(b.currentPeriodEnd)}`;
  const text =
    b.reason === "payment_failed" ? "Your team can still clock in while we try again over the next few days. Update your card so it doesn't stop."
      : b.reason === "trial_no_card" ? `Add a card before ${on(b.trialEndsAt)} and nothing stops. You won't be charged until then.`
      : b.cancelAtPeriodEnd ? "You've cancelled, so you won't be charged again. Your team can clock in until then."
      : b.reason === "trial_with_card" ? `Your card is saved. The first payment is on ${on(b.trialEndsAt)}: ${amount} for ${count(b.activeEmployees, "person", "people")} at today's numbers.`
      : !b.bill ? `You haven't added anyone who clocks in. When you do, it's ${inWords(plan)}.`
      : `${billLines(plan, b.activeEmployees).map(([what]) => what).join(" and ")}, ${yearly ? "once a year" : "every month"}.`;

  return (
    <div className="pt-6">
      {b.practice && <Notice className="mb-5">This is practice. No money moves, and your team can always clock in.</Notice>}
      <p className="font-brand text-[2.4rem] font-extrabold leading-[1.02]">{title}</p>
      <p className="mt-2 max-w-xl text-[17px] leading-relaxed text-muted-foreground">{text}</p>
      {b.hasSubscription ? (
        <div className="mt-5 flex flex-wrap gap-2.5">
          <Button className="h-12" disabled={portal.isPending} onClick={() => portal.mutate(undefined)}>{b.paymentFailed ? "Update your card" : b.cancelAtPeriodEnd ? "Carry on with it" : "Card, invoices and plan"}</Button>
        </div>
      ) : (
        choices
      )}
      <p className="mt-6 max-w-xl text-[15px] leading-relaxed text-muted-foreground">You only pay for staff who can clock in. Managers are free. Stop someone's account and they come off your bill that day. Payments are handled by Stripe, and you can cancel there whenever you like.</p>
    </div>
  );
}
