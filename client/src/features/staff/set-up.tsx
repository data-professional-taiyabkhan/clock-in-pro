import { lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { refresh } from "@/lib/session";
import { cleanError } from "@/lib/types";
import { useInstall } from "@/lib/install";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { StepClock } from "@/components/app/kit";
import { ClockScreen } from "@/components/face/clock-screen";
import { PinSetUp } from "@/components/face/pin-screen";

const openCamera = () => import("@/components/face/face-camera");
const FaceCamera = lazy(() => openCamera().then((m) => ({ default: m.FaceCamera })));

/** The version of the wording below. Change it whenever what people agree to changes. */
export const CONSENT_VERSION = "2.0";

type Step = "choose" | "agree" | "face" | "pin" | "spare" | "ready";

interface SetUpProps {
  firstName: string;
  workplace: string;
  /** Skip straight to the face check, for someone redoing theirs. */
  start?: "choose" | "agree";
  hasPin: boolean;
  hasFace?: boolean;
  /** Off when the workplace doesn't use the face check. */
  faces: boolean;
  onDone: () => void;
  /** Where "not now" goes, if there's somewhere to go. */
  onLater?: () => void;
}

/** From nothing to ready to clock in: pick a way, do it once, finished. Used by the set-up link and inside the app. */
export function SetUp({ firstName, workplace, start = "choose", hasPin, hasFace, faces, onDone, onLater }: SetUpProps) {
  const [step, setStep] = useState<Step>(start);
  const [withFace, setWithFace] = useState(false);
  const { toast } = useToast();
  /** Came from inside the app, just for the face check. */
  const redo = start === "agree";
  const back = useCallback(() => setStep(redo ? "agree" : "choose"), [redo]);

  useEffect(() => { window.scrollTo(0, 0); }, [step]);
  useEffect(() => {
    if (step === "agree") { openCamera(); import("@/lib/face/tracker").then((m) => m.loadFaceTracker()).catch(() => undefined); }
  }, [step]);

  const agree = useMutation({
    mutationFn: () => apiRequest("/api/user/consent", { method: "POST", body: { consentType: "face_biometric", consentGiven: true, policyVersion: CONSENT_VERSION } }),
    onSuccess: () => setStep("face"),
    onError: (e) => toast({ title: "That didn't save", description: cleanError(e), variant: "destructive" }),
  });

  const faceSaved = useCallback(async () => {
    setWithFace(true);
    await refresh("/api/user");
    if (redo) return onDone();
    setStep(hasPin ? "ready" : "spare");
  }, [hasPin, onDone, redo]);
  const pinSaved = useCallback(async () => {
    await refresh("/api/user");
    setStep("ready");
  }, []);

  if (step === "face") {
    return (
      <Suspense fallback={<ClockScreen label="Face check" onClose={back}><span /></ClockScreen>}>
        <FaceCamera purpose="set-up" firstName={firstName} onDone={faceSaved} onClose={back} onUsePin={redo ? undefined : () => setStep("pin")} />
      </Suspense>
    );
  }
  if (step === "pin") return <PinSetUp backup={withFace} onDone={pinSaved} onClose={withFace ? () => setStep("spare") : back} />;

  return (
    <div className="mx-auto w-full max-w-md">
      {step === "choose" && !faces && (
        <>
          <Title text="4 to 8 numbers that only you know. You'll type it when you get to work.">Choose a PIN to clock in with</Title>
          <Button size="lg" className="mt-8 w-full" onClick={() => setStep("pin")}>Choose my PIN</Button>
        </>
      )}
      {step === "choose" && faces && (
        <>
          <Title text="Pick either one. They count the same, and you can switch whenever you like.">How do you want to clock in?</Title>
          <div className="mt-7 space-y-3.5">
            <Way art={<FaceArt />} title="With your face" text="Look at your phone and turn your head. It takes a few seconds." onClick={() => setStep("agree")} />
            <Way art={<PinArt />} title="With a PIN" text="Type 4 to 8 numbers that only you know." onClick={() => setStep("pin")} />
          </div>
          {onLater && <Button variant="ghost" className="mt-5 h-12 w-full" onClick={onLater}>Not now</Button>}
        </>
      )}

      {step === "agree" && (
        <>
          <Title>{hasFace ? "Set up your face again" : "Before you use your face"}</Title>
          <ul className="mt-6 space-y-4 text-[17px] leading-relaxed">
            <Point>The camera takes three pictures. They go to our server to be checked, and then they're thrown away.</Point>
            <Point>We keep a list of numbers that describes your face, not a photo. It's only used to check it's you clocking in at {workplace}.</Point>
            <Point>You can delete it whenever you like, from Me. It also goes if your account is closed.</Point>
            <Point>It's your choice. A PIN works just as well, and nobody can make you use your face.</Point>
          </ul>
          <div className="mt-8 space-y-3">
            <Button size="lg" className="w-full" disabled={agree.isPending} onClick={() => agree.mutate()}>I agree, use my face</Button>
            <Button size="lg" variant="outline" className="w-full" disabled={agree.isPending} onClick={() => (redo ? onLater?.() : setStep("pin"))}>{hasFace ? "Leave it as it is" : redo ? "Not now" : "Use a PIN instead"}</Button>
          </div>
          <p className="mt-5 text-center text-[15px] text-muted-foreground">
            <Link href="/privacy#faces" className="underline underline-offset-4 hover:text-foreground">Exactly what we keep, and for how long</Link>
          </p>
        </>
      )}

      {step === "spare" && (
        <>
          <Title text="If it's too dark, or the camera won't play, you can type a PIN and still be on time.">Add a PIN as a spare?</Title>
          <div className="mt-8 space-y-3">
            <Button size="lg" className="w-full" onClick={() => setStep("pin")}>Choose a PIN</Button>
            <Button size="lg" variant="outline" className="w-full" onClick={() => setStep("ready")}>Skip it</Button>
          </div>
        </>
      )}

      {step === "ready" && <Ready firstName={firstName} withFace={withFace} onDone={onDone} />}
    </div>
  );
}

function Ready({ firstName, withFace, onDone }: { firstName: string; withFace: boolean; onDone: () => void }) {
  return (
    <div className="text-center">
      <StepClock done className="mx-auto h-24 w-24" />
      <h1 className="mt-6 text-balance font-brand text-[3.25rem] font-extrabold leading-[0.95]">You're ready, {firstName}</h1>
      <p className="mx-auto mt-3 max-w-sm text-balance text-lg leading-relaxed text-muted-foreground">
        When you get to work, open Clock-In Pro and press Clock in. {withFace ? "Then look at your phone." : "Then type your PIN."}
      </p>
      <HomeScreen className="mt-8 text-left" />
      <Button size="lg" className="mt-6 w-full" onClick={onDone}>Go to the clock</Button>
    </div>
  );
}

/** A web page is easy to lose. An icon on the home screen isn't. */
export function HomeScreen({ className }: { className?: string }) {
  const { way, ask } = useInstall();
  if (way === "none") return null;
  return (
    <div className={className}>
      <div className="flex gap-4 rounded-3xl border border-border bg-card p-4">
        <img src="/icon-192.png" alt="" className="h-14 w-14 rounded-2xl" />
        <div className="min-w-0 flex-1">
          <p className="text-[17px] font-semibold leading-snug">Put it on your home screen</p>
          {way === "ask" && <Button size="sm" variant="outline" className="mt-2.5 h-11" onClick={ask}>Add the icon</Button>}
          {way === "iphone" && <p className="mt-1 leading-relaxed text-muted-foreground">Tap your browser's Share button, then <b className="text-foreground">Add to Home Screen</b>.</p>}
          {way === "android" && <p className="mt-1 leading-relaxed text-muted-foreground">Open your browser's menu, then tap <b className="text-foreground">Add to Home screen</b>.</p>}
        </div>
      </div>
    </div>
  );
}

const Title = ({ children, text }: { children: ReactNode; text?: ReactNode }) => (
  <>
    <h1 className="text-balance font-brand text-[clamp(2.75rem,12vw,3.5rem)] font-extrabold leading-[0.95]">{children}</h1>
    {text && <p className="mt-3 text-lg leading-relaxed text-muted-foreground">{text}</p>}
  </>
);

const Point = ({ children }: { children: ReactNode }) => (
  <li className="flex gap-3.5">
    <span aria-hidden className="mt-[0.55rem] h-3 w-3 shrink-0 rounded-full border-[2.5px] border-fence" />
    <span>{children}</span>
  </li>
);

/** Both ways look the same size and weight on purpose: nobody should feel pushed towards the face check. */
const Way = ({ art, title, text, onClick }: { art: ReactNode; title: string; text: string; onClick: () => void }) => (
  <button type="button" onClick={onClick} className="flex w-full items-center gap-5 rounded-3xl border-2 border-border bg-card p-4 pr-5 text-left transition-transform hover:border-foreground/40 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
    <span className="h-[92px] w-[92px] shrink-0">{art}</span>
    <span>
      <span className="block font-brand text-[1.9rem] font-extrabold leading-none">{title}</span>
      <span className="mt-1.5 block text-base leading-snug text-muted-foreground">{text}</span>
    </span>
  </button>
);

const FaceArt = () => (
  <svg viewBox="0 0 92 92" aria-hidden className="h-full w-full">
    <rect width="92" height="92" rx="20" className="fill-[#E3E1FF] dark:fill-[#2B2F78]" />
    <ellipse cx="46" cy="46" rx="29" ry="36" fill="#FFFFFF" className="dark:fill-[#171C46]" stroke="#3DDC97" strokeWidth="4" />
    <path d="M31 84 C31 66 38 62 46 62 S61 66 61 84 Z" fill="#4F46E5" />
    <ellipse cx="46" cy="44" rx="14.5" ry="17" fill="#C98F68" />
    <path d="M31 43 C29 26 38 22 46 22 S63 26 61 43 C58 36 53 33 46 33 S34 36 31 43 Z" fill="#2B1B12" />
    <circle cx="40" cy="45" r="1.9" fill="#1A1838" /><circle cx="52" cy="45" r="1.9" fill="#1A1838" />
    <path d="M41 53 Q46 57 51 53" fill="none" stroke="#1A1838" strokeWidth="2" strokeLinecap="round" />
  </svg>
);
const PinArt = () => (
  <svg viewBox="0 0 92 92" aria-hidden className="h-full w-full">
    <rect width="92" height="92" rx="20" className="fill-[#FCE8C8] dark:fill-[#4A3516]" />
    {[0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => (
      <g key={`${r}${c}`}>
        <rect x={16 + c * 21} y={16 + r * 21} width="18" height="18" rx="6" fill={r === 1 && c === 1 ? "#3DDC97" : "#FFFFFF"} />
        <text x={25 + c * 21} y={30 + r * 21} textAnchor="middle" fontSize="14" fill="#0E1330" className="font-brand font-extrabold">{r * 3 + c + 1}</text>
      </g>
    )))}
  </svg>
);
