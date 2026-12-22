import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { Link, useLocation, useSearch } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { EmailCodeForm, codeSent, type CodeSent } from "@/components/auth/email-code-form";
import { Field } from "@/components/app/kit";
import { Street, StreetTitle, TextLink, Trouble } from "@/components/app/street";
import { CHARGING, START } from "@/lib/billing";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { cleanError } from "@/lib/types";
import { cn } from "@/lib/utils";

const toSlug = (text: string) =>
  text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " and ").replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 50);

type Plan = "monthly" | "annual";

export default function SignupPage() {
  const [, go] = useLocation();
  const yearly = new URLSearchParams(useSearch()).get("plan") === "annual";
  const [form, setForm] = useState({ orgName: "", firstName: "", lastName: "", email: "", password: "" });
  const [slug, setSlug] = useState<string | null>(null);
  const [plan, setPlan] = useState<Plan>(yearly ? "annual" : "monthly");
  const [sent, setSent] = useState<CodeSent | null>(null);
  const link = slug ?? toSlug(form.orgName);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const start = useMutation({
    mutationFn: () => apiRequest("/api/signup", { method: "POST", body: { ...form, slug: link, plan } }),
    onSuccess: (r) => setSent(codeSent(r)),
    onError: (e) => { if (/link/i.test(cleanError(e))) setSlug(link); },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); start.mutate(); };

  /** The business now exists. Add a card on Stripe's page, or go straight in if there isn't one to go to. */
  const finish = async (r: { user?: unknown; checkoutUrl?: string | null }) => {
    if (r.checkoutUrl) { window.location.href = r.checkoutUrl; return; }
    queryClient.clear();
    queryClient.setQueryData(["/api/user"], r.user);
    go("/");
  };
  const problem = start.isError ? cleanError(start.error) : "";
  const linkProblem = /link/i.test(problem) ? problem : undefined;

  return (
    <Street name={form.orgName || "Your business"}>
      {sent ? (
        <EmailCodeForm key={sent.challenge} sent={sent} verifyUrl="/api/signup/verify" why="It shows us the address is yours." submitLabel="Carry on" backLabel="Change my details" onVerified={finish} onBack={() => setSent(null)} />
      ) : (
        <>
          <StreetTitle text={CHARGING ? "Thirty days with everything on. Nothing is charged until day 31, and you can cancel before then." : "No card, and no limit on people or sites. If we ever start charging, we'll email you at least 30 days before."}>{START}</StreetTitle>
          <form onSubmit={submit} className="mt-7 space-y-5">
            <div className="space-y-2">
              <Field label="Business name">{(id) => <Input id={id} autoComplete="organization" required minLength={2} maxLength={80} value={form.orgName} onChange={set("orgName")} />}</Field>
              {slug === null ? (
                link && (
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    Your staff will sign in at <span className="break-all font-medium text-foreground">{window.location.host}/org/{link}</span>{" "}
                    <button type="button" onClick={() => setSlug(link)} className="underline underline-offset-4 hover:text-foreground">Change</button>
                  </p>
                )
              ) : (
                <Field label="Your staff's sign-in address" error={linkProblem} hint={`${window.location.host}/org/${link}`}>
                  {(id, bad) => <Input id={id} aria-invalid={bad} required minLength={2} maxLength={50} pattern="[a-z0-9\-]+" title="Small letters, numbers and hyphens" autoCapitalize="off" value={slug} onChange={(e) => { setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-")); start.reset(); }} />}
                </Field>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="First name">{(id) => <Input id={id} autoComplete="given-name" required maxLength={60} value={form.firstName} onChange={set("firstName")} />}</Field>
              <Field label="Last name">{(id) => <Input id={id} autoComplete="family-name" required maxLength={60} value={form.lastName} onChange={set("lastName")} />}</Field>
            </div>
            <Field label="Your email">{(id) => <Input id={id} type="email" autoComplete="username" autoCapitalize="off" required value={form.email} onChange={set("email")} />}</Field>
            <Field label="Password" hint="At least 8 characters.">{(id) => <PasswordInput id={id} autoComplete="new-password" required minLength={8} value={form.password} onChange={set("password")} />}</Field>

            {CHARGING && <fieldset>
              <legend className="text-[15px] font-semibold">After the free month</legend>
              <div className="mt-2 grid grid-cols-2 gap-3">
                {([["monthly", "£3.50", "a person, each month"], ["annual", "£36", "a person, each year"]] as const).map(([value, price, per]) => (
                  <label key={value} className={cn("cursor-pointer rounded-2xl border-2 bg-card p-3.5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring", plan === value ? "border-foreground" : "border-border")}>
                    <input type="radio" name="plan" value={value} checked={plan === value} onChange={() => setPlan(value)} className="sr-only" />
                    <span className="block text-[15px] font-semibold">{value === "monthly" ? "Pay monthly" : "Pay yearly"}</span>
                    <span className="mt-1 block font-brand text-3xl font-extrabold leading-none">{price}</span>
                    <span className="mt-1 block text-sm leading-snug text-muted-foreground">{per}{value === "annual" && ", so £3 a month"}</span>
                  </label>
                ))}
              </div>
              <p className="mt-2 text-sm text-muted-foreground">Only for staff who clock in. Managers are free.</p>
            </fieldset>}

            <Trouble>{problem && !linkProblem && problem}</Trouble>
            <Button type="submit" size="lg" className="w-full" disabled={start.isPending}>{start.isPending ? "Sending your code" : "Carry on"}</Button>
            <p className="text-sm leading-relaxed text-muted-foreground">
              By carrying on you agree to the <Link href="/terms" className="underline underline-offset-4 hover:text-foreground">terms</Link> and the <Link href="/privacy" className="underline underline-offset-4 hover:text-foreground">privacy notice</Link>.
            </p>
          </form>
          <p className="mt-7 text-base text-muted-foreground">Already have an account? <Link href="/login" className={cn(TextLink, "text-foreground")}>Sign in</Link></p>
        </>
      )}
    </Street>
  );
}
