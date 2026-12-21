import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { OTPInput, REGEXP_ONLY_DIGITS, type SlotProps } from "input-otp";
import { ArrowLeft, ArrowRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiRequest, ApiError } from "@/lib/queryClient";
import { cleanError } from "@/lib/types";
import { cn } from "@/lib/utils";

const LENGTH = 6;

type EmailCodeFormProps = {
  /** Opaque challenge token returned by /api/signup or /api/login. */
  challenge: string;
  /** Masked address to show, e.g. "ja•••@riverside.co.uk". */
  maskedEmail: string;
  /** "/api/signup/verify" or "/api/login/verify". */
  verifyUrl: string;
  /** Seconds before "Resend code" unlocks. */
  resendAfter?: number;
  submitLabel: string;
  backLabel: string;
  onVerified: (result: any) => void | Promise<void>;
  onBack: () => void;
};

function CodeSlot({ char, hasFakeCaret, isActive, error }: SlotProps & { error: boolean }) {
  return (
    <div
      className={cn(
        "relative flex h-14 w-full min-w-0 items-center justify-center rounded-xl border bg-background/80 font-mono text-2xl font-semibold tabular-nums text-foreground shadow-sm transition-all",
        char ? "border-primary/50 bg-primary/5" : "border-input",
        isActive && "border-primary ring-4 ring-primary/15",
        error && !char && "border-destructive/50",
      )}
    >
      {char}
      {hasFakeCaret && (
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="h-7 w-px animate-pulse bg-foreground" />
        </span>
      )}
    </div>
  );
}

/** One-time code entry: typing, paste and email-app autofill all work; submits itself at 6 digits. */
export function EmailCodeForm({ challenge, maskedEmail, verifyUrl, resendAfter = 30, submitLabel, backLabel, onVerified, onBack }: EmailCodeFormProps) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(resendAfter);
  const [finished, setFinished] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const refocus = () => requestAnimationFrame(() => inputRef.current?.focus());

  const verify = useMutation({
    mutationFn: (value: string) => apiRequest(verifyUrl, { method: "POST", body: { challenge, code: value } }),
    onSuccess: async (result) => {
      setFinished(true);
      await onVerified(result);
    },
    onError: (err) => {
      setError(cleanError(err));
      setCode("");
      refocus();
    },
  });

  const resend = useMutation({
    mutationFn: () => apiRequest("/api/auth/resend-code", { method: "POST", body: { challenge } }),
    onSuccess: (result) => {
      setError(null);
      setNotice(`New code sent to ${result?.email ?? maskedEmail}. Earlier codes no longer work.`);
      setCooldown(typeof result?.resendAfter === "number" ? result.resendAfter : 30);
      setCode("");
      refocus();
    },
    onError: (err) => {
      const retry = err instanceof ApiError ? err.data?.retryAfter : undefined;
      if (typeof retry === "number") setCooldown(retry);
      setNotice(null);
      setError(cleanError(err));
    },
  });

  const busy = verify.isPending || finished;

  function submit(value: string) {
    if (value.length !== LENGTH || busy) return;
    setError(null);
    setNotice(null);
    verify.mutate(value);
  }

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        submit(code);
      }}
    >
      <p className="text-center text-sm text-muted-foreground">
        Enter the 6-digit code we sent to <span className="font-medium text-foreground">{maskedEmail}</span>.
        <br />
        It expires in 10 minutes.
      </p>

      <OTPInput
        ref={inputRef}
        maxLength={LENGTH}
        value={code}
        onChange={(value) => {
          setCode(value);
          if (error) setError(null);
        }}
        onComplete={(value: string) => submit(value)}
        pattern={REGEXP_ONLY_DIGITS}
        pasteTransformer={(pasted) => pasted.replace(/\D/g, "").slice(0, LENGTH)}
        inputMode="numeric"
        autoComplete="one-time-code"
        aria-label="6-digit code"
        autoFocus
        disabled={busy}
        containerClassName={cn("w-full", busy && "opacity-60")}
        render={({ slots }) => (
          <div className="grid w-full grid-cols-6 gap-2 sm:gap-2.5">
            {slots.map((slot, i) => (
              <CodeSlot key={i} {...slot} error={Boolean(error)} />
            ))}
          </div>
        )}
      />

      {error && (
        <p role="alert" className="text-center text-sm text-destructive">
          {error}
        </p>
      )}
      {notice && !error && <p className="text-center text-sm text-success">{notice}</p>}

      <Button
        type="submit"
        className="brand-gradient h-11 w-full rounded-xl text-white shadow-glow hover:opacity-95"
        disabled={busy || code.length !== LENGTH}
      >
        {busy ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" /> Checking…
          </>
        ) : (
          <>
            {submitLabel} <ArrowRight className="h-4 w-4" />
          </>
        )}
      </Button>

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <button
          type="button"
          onClick={onBack}
          disabled={busy}
          className="inline-flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> {backLabel}
        </button>
        <button
          type="button"
          onClick={() => resend.mutate()}
          disabled={busy || cooldown > 0 || resend.isPending}
          className="font-medium text-primary hover:underline disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline"
        >
          {resend.isPending ? "Sending…" : cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
        </button>
      </div>

      <p className="text-center text-xs text-muted-foreground">Can't see it? Check your spam or promotions folder.</p>
    </form>
  );
}
