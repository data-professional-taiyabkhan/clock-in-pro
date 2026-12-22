import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { PasswordInput } from "@/components/ui/password-input";
import { Field } from "@/components/app/kit";
import { Street, StreetTitle, Trouble } from "@/components/app/street";
import { apiRequest } from "@/lib/queryClient";
import { cleanError } from "@/lib/types";

export default function ResetPasswordPage() {
  const [, go] = useLocation();
  const [password, setPassword] = useState("");
  const [token] = useState(() => new URLSearchParams(window.location.search).get("token"));
  const save = useMutation({ mutationFn: () => apiRequest("/api/password/reset", { method: "POST", body: { token, newPassword: password } }) });
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(); };
  // Staff go back to their workplace's page, managers to the main one
  const path = typeof save.data?.signInPath === "string" && /^\/(?!\/)/.test(save.data.signInPath) ? save.data.signInPath : "/login";
  const dead = !token || (save.isError && /link/i.test(cleanError(save.error)));

  return (
    <Street>
      {save.isSuccess ? (
        <>
          <StreetTitle text="Your new password is saved. For safety, you've been signed out everywhere else.">All done</StreetTitle>
          <Button size="lg" className="mt-7" onClick={() => go(path)}>Sign in</Button>
        </>
      ) : dead ? (
        <>
          <StreetTitle text="Links to choose a new password work once, for an hour. Ask for a fresh one.">That link has run out</StreetTitle>
          <Button asChild size="lg" className="mt-7"><Link href="/forgot-password">Send me a new link</Link></Button>
        </>
      ) : (
        <>
          <StreetTitle>Choose a new password</StreetTitle>
          <form onSubmit={submit} className="mt-7 space-y-5">
            <Field label="New password" hint="At least 8 characters.">{(id) => <PasswordInput id={id} autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
            <Trouble>{save.isError && cleanError(save.error)}</Trouble>
            <Button type="submit" size="lg" className="w-full" disabled={save.isPending}>{save.isPending ? "Saving" : "Save it"}</Button>
          </form>
        </>
      )}
    </Street>
  );
}
