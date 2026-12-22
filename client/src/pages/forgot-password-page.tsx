import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/app/kit";
import { Street, StreetTitle, TextLink, Trouble } from "@/components/app/street";
import { apiRequest } from "@/lib/queryClient";
import { cleanError } from "@/lib/types";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const ask = useMutation({ mutationFn: () => apiRequest("/api/password/forgot", { method: "POST", body: { email: email.trim() } }) });
  const submit = (e: FormEvent) => { e.preventDefault(); ask.mutate(); };

  return (
    <Street>
      {ask.isSuccess ? (
        <>
          <StreetTitle text={<>If <b className="text-foreground">{email.trim()}</b> has an account, there's an email on its way with a link to choose a new password. The link works for an hour.</>}>Check your email</StreetTitle>
          <p className="mt-5 text-base text-muted-foreground">Not there after a few minutes? Look in your spam folder, or <button type="button" onClick={() => ask.reset()} className={TextLink}>try another address</button>.</p>
        </>
      ) : (
        <>
          <StreetTitle text="Tell us your email and we'll send you a link to choose a new one.">Forgotten your password?</StreetTitle>
          <form onSubmit={submit} className="mt-7 space-y-5">
            <Field label="Email">{(id) => <Input id={id} type="email" autoComplete="username" autoCapitalize="off" required value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
            <Trouble>{ask.isError && cleanError(ask.error)}</Trouble>
            <Button type="submit" size="lg" className="w-full" disabled={ask.isPending}>{ask.isPending ? "Sending" : "Send me the link"}</Button>
          </form>
          <p className="mt-7"><Link href="/login" className={TextLink}>Back to sign in</Link></p>
        </>
      )}
    </Street>
  );
}
