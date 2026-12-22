import { useCallback, useState, type FormEvent } from "react";
import { Link, useLocation, useParams } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ApiError, apiRequest, queryClient } from "@/lib/queryClient";
import { cleanError, type SafeUser } from "@/lib/types";
import { setTimeZone } from "@/lib/format";
import { rememberWorkplace } from "@/lib/install";
import { colourOf, typeOn } from "@/lib/colour";
import type { PublicOrg } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { PasswordInput } from "@/components/ui/password-input";
import { Field } from "@/components/app/kit";
import { Waiting, WorkplaceName } from "@/components/app/frame";
import { Street, StreetTitle, Trouble } from "@/components/app/street";
import { SetUp } from "@/features/staff/set-up";

type LinkState =
  | { state: "ready" | "done" | "expired"; firstName: string; email: string; role: string; organisation: PublicOrg | null }
  | { state: "unknown" };

/** What the set-up link opens: choose a password, then how to clock in. Two minutes, start to finish, on their own phone. */
export default function SetupPage() {
  const { token = "" } = useParams<{ token: string }>();
  const [, go] = useLocation();
  const [password, setPassword] = useState("");
  const [person, setPerson] = useState<SafeUser | null>(null);

  const { data: link, error, isLoading, refetch } = useQuery<LinkState>({
    queryKey: ["/api/setup", token],
    queryFn: () => apiRequest(`/api/setup/${encodeURIComponent(token)}`).catch((e) => { if (e instanceof ApiError && e.status === 404) return { state: "unknown" as const }; throw e; }),
    staleTime: Infinity,
  });

  const save = useMutation({
    mutationFn: (): Promise<SafeUser> => apiRequest(`/api/setup/${encodeURIComponent(token)}`, { method: "POST", body: { password } }),
    onSuccess: (user) => {
      queryClient.setQueryData(["/api/user"], user);
      if (user.role === "admin") return go("/");
      if (link?.state === "ready" && link.organisation) rememberWorkplace(link.organisation.slug);
      window.scrollTo(0, 0);
      setPerson(user);
    },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(); };
  const finished = useCallback(() => go("/"), [go]);

  if (isLoading) return <Waiting />;
  if (error || !link) {
    return (
      <Street>
        <StreetTitle text="Check your signal, then try again.">We couldn't open that</StreetTitle>
        <Button size="lg" className="mt-7" onClick={() => refetch()}>Try again</Button>
      </Street>
    );
  }

  const org = link.state === "unknown" ? null : link.organisation;
  if (person && org) {
    setTimeZone("Europe/London");
    return (
      <div className="flex min-h-[100dvh] flex-col px-4 pb-10 sm:px-6">
        <header className="mx-auto flex h-16 w-full max-w-md items-center"><WorkplaceName org={org} /></header>
        <main className="flex flex-1 flex-col pt-4 sm:justify-center sm:pt-0">
          <SetUp firstName={person.firstName} workplace={org.name} hasPin={!!person.pinEnabled} faces={org.faceCheck} onDone={finished} />
        </main>
      </div>
    );
  }

  const colour = colourOf(org);
  const shop = org ? { name: org.name, colour, logoUrl: org.logoUrl, photoUrl: org.wallpaperUrl, theirs: true } : {};
  const manager = link.state !== "unknown" && link.role === "admin";
  return (
    <Street {...shop}>
      {link.state === "ready" && org ? (
        <>
          <StreetTitle text={manager ? <>You're being added as a manager at {org.name}. Choose a password and you're in.</> : <>You'll clock in at {org.name} with your phone. First, choose a password.</>}>Hello, {link.firstName}</StreetTitle>
          <form onSubmit={submit} className="mt-7 space-y-5">
            {/* So the phone's password manager saves it against the right address */}
            <input type="email" name="username" autoComplete="username" value={link.email} readOnly className="sr-only" tabIndex={-1} aria-hidden />
            <Field label="Choose a password" hint={<>At least 8 characters. You'll sign in as <b className="font-semibold text-foreground">{link.email}</b>.</>}>
              {(id) => <PasswordInput id={id} autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />}
            </Field>
            <Trouble>{save.isError && (save.error instanceof ApiError ? cleanError(save.error) : "No connection. Check your signal and try again.")}</Trouble>
            <Button type="submit" size="lg" className="w-full" style={{ backgroundColor: colour, color: typeOn(colour) }} disabled={save.isPending}>{save.isPending ? "One moment" : "Next"}</Button>
          </form>
        </>
      ) : link.state === "done" && org ? (
        <>
          <StreetTitle text="Sign in with your email and the password you chose.">You've already set up</StreetTitle>
          <Button asChild size="lg" className="mt-7"><Link href={manager ? "/login" : `/org/${org.slug}`}>Sign in</Link></Button>
        </>
      ) : (
        <StreetTitle text={link.state === "expired" ? "Set-up links work for 14 days. Ask your manager to send you a new one." : "It may have been cut short when it was copied, or replaced by a newer one. Ask your manager to send it again."}>
          {link.state === "expired" ? "This link has run out" : "That link isn't right"}
        </StreetTitle>
      )}
    </Street>
  );
}
