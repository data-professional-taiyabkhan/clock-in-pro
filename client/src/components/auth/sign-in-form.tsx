import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { ApiError, apiRequest, queryClient } from "@/lib/queryClient";
import { cleanError } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Field } from "@/components/app/kit";
import { TextLink, Trouble } from "@/components/app/street";
import { EmailCodeForm, codeSent, type CodeSent } from "./email-code-form";

/** Email and password. Managers then confirm with a code from their inbox; staff go straight in. */
export function SignInForm({ title, organizationId, buttonStyle, children }: { title: ReactNode; organizationId?: number; buttonStyle?: React.CSSProperties; children?: ReactNode }) {
  const [, go] = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sent, setSent] = useState<CodeSent | null>(null);

  const signedIn = (user: unknown) => {
    queryClient.clear();
    queryClient.setQueryData(["/api/user"], user);
    go("/");
  };
  const signIn = useMutation({
    mutationFn: () => apiRequest("/api/login", { method: "POST", body: { email, password, organizationId } }),
    onSuccess: (r) => { const code = codeSent(r); if (code) setSent(code); else signedIn(r); },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); signIn.mutate(); };

  if (sent) {
    return (
      <EmailCodeForm
        key={sent.challenge}
        sent={sent}
        verifyUrl="/api/login/verify"
        why="Manager accounts are checked every time, because they can see everyone's hours."
        submitLabel="Sign in"
        backLabel="Back"
        onVerified={signedIn}
        onBack={() => { setSent(null); setPassword(""); signIn.reset(); }}
      />
    );
  }

  return (
    <>
      {title}
      <form onSubmit={submit} className="mt-7 space-y-5">
        <Field label="Email">{(id) => <Input id={id} type="email" autoComplete="username" autoCapitalize="off" required value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
        <Field label={<span className="flex items-baseline justify-between gap-4">Password <Link href="/forgot-password" className="text-[15px] font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground">Forgotten it?</Link></span>}>
          {(id) => <PasswordInput id={id} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />}
        </Field>
        <Trouble>{signIn.isError && (signIn.error instanceof ApiError ? cleanError(signIn.error) : "No connection. Check your signal and try again.")}</Trouble>
        <Button type="submit" size="lg" className="w-full" style={buttonStyle} disabled={signIn.isPending}>{signIn.isPending ? "One moment" : "Sign in"}</Button>
      </form>
      {children && <div className="mt-7 space-y-2 text-base text-muted-foreground [&_a]:text-foreground">{children}</div>}
    </>
  );
}
