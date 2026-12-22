import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { OTPInput, REGEXP_ONLY_DIGITS } from "input-otp";
import { Button } from "@/components/ui/button";
import { StreetTitle, TextLink, Trouble } from "@/components/app/street";
import { ApiError, apiRequest } from "@/lib/queryClient";
import { cleanError } from "@/lib/types";
import { cn } from "@/lib/utils";

const LENGTH = 6;

export interface CodeSent {
  /** The server's name for this code. */
  challenge: string;
  /** "ja•••@riverside.co.uk" */
  email: string;
  resendAfter: number;
}
/** The server's reply when it has emailed a code, or nothing. */
export const codeSent = (r: any): CodeSent | null => (r?.challenge && (r.requiresCode || r.verificationRequired) ? { challenge: r.challenge, email: r.email, resendAfter: r.resendAfter ?? 30 } : null);

interface EmailCodeFormProps {
  sent: CodeSent;
  verifyUrl: "/api/signup/verify" | "/api/login/verify";
  why: string;
  submitLabel: string;
  backLabel: string;
  onVerified: (result: any) => void | Promise<void>;
  onBack: () => void;
}

/** The 6-digit code from their inbox. Typing, pasting and the phone's autofill all work, and it submits itself. */
export function EmailCodeForm({ sent, verifyUrl, why, submitLabel, backLabel, onVerified, onBack }: EmailCodeFormProps) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [wait, setWait] = useState(sent.resendAfter);
  const [finished, setFinished] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const refocus = () => requestAnimationFrame(() => input.current?.focus());

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const verify = useMutation({
    mutationFn: (value: string) => apiRequest(verifyUrl, { method: "POST", body: { challenge: sent.challenge, code: value } }),
    onSuccess: async (result) => { setFinished(true); await onVerified(result); },
    onError: (e) => { setError(cleanError(e)); setCode(""); refocus(); },
  });
  const resend = useMutation({
    mutationFn: () => apiRequest("/api/auth/resend-code", { method: "POST", body: { challenge: sent.challenge } }),
    onSuccess: (r) => { setError(""); setNotice("We've sent a new code. The old one no longer works."); setWait(r?.resendAfter ?? 30); setCode(""); refocus(); },
    onError: (e) => { const retry = e instanceof ApiError ? e.data?.retryAfter : undefined; if (typeof retry === "number") setWait(retry); setNotice(""); setError(cleanError(e)); },
  });

  const busy = verify.isPending || finished;
  const submit = (value: string) => {
    if (value.length !== LENGTH || busy) return;
    setError("");
    setNotice("");
    verify.mutate(value);
  };

  return (
    <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); submit(code); }}>
      <StreetTitle text={<>We've sent a 6-digit code to <b className="text-foreground">{sent.email}</b>. {why} It works for 10 minutes.</>}>Check your email</StreetTitle>
      <OTPInput
        ref={input}
        maxLength={LENGTH}
        value={code}
        onChange={(v) => { setCode(v); if (v) setError(""); }}
        onComplete={submit}
        pattern={REGEXP_ONLY_DIGITS}
        pasteTransformer={(pasted) => pasted.replace(/\D/g, "").slice(0, LENGTH)}
        inputMode="numeric"
        autoComplete="one-time-code"
        aria-label="6-digit code"
        autoFocus
        disabled={busy}
        render={({ slots }) => (
          <div className="grid w-full grid-cols-6 gap-2">
            {slots.map((s, i) => (
              <span
                key={i}
                className={cn(
                  "relative grid h-16 place-items-center rounded-xl border-2 bg-card font-brand text-4xl font-extrabold leading-none",
                  s.isActive ? "border-ring" : error ? "border-destructive/60" : "border-input",
                  busy && "opacity-60",
                )}
              >
                {s.char}
                {s.hasFakeCaret && <span className="absolute h-8 w-0.5 animate-pulse bg-foreground" />}
              </span>
            ))}
          </div>
        )}
      />
      <Trouble>{error}</Trouble>
      {notice && !error && <p role="status" className="text-[15px] font-medium text-success">{notice}</p>}
      <Button type="submit" size="lg" className="w-full" disabled={busy || code.length !== LENGTH}>{busy ? "Checking" : submitLabel}</Button>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 text-[15px]">
        <button type="button" onClick={onBack} disabled={busy} className={cn(TextLink, "py-1")}>{backLabel}</button>
        <button type="button" onClick={() => resend.mutate()} disabled={busy || wait > 0 || resend.isPending} className={cn(TextLink, "py-1 disabled:font-normal disabled:text-muted-foreground disabled:no-underline")}>
          {resend.isPending ? "Sending" : wait > 0 ? `New code in ${wait}s` : "Send a new code"}
        </button>
      </div>
      <p className="text-[15px] text-muted-foreground">Not there? Look in your spam or promotions folder.</p>
    </form>
  );
}
