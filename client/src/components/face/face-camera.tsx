import { useEffect, useRef, type CSSProperties } from "react";
import { KeyRound } from "lucide-react";
import { useFaceCheck, type Purpose, type Step } from "@/lib/face/use-face-check";
import { cameInAt } from "@/lib/attendance";
import { cn } from "@/lib/utils";
import { BigButton, ClockScreen, Done, Stopped, arrived } from "./clock-screen";

const ASPECT = 0.78; // width / height of the camera window

const PROMPT: Record<Step, string> = {
  front: "Look straight ahead",
  left: "Turn your head left",
  right: "Turn your head right",
};

interface FaceCameraProps {
  purpose: Purpose;
  firstName?: string;
  /** Shown once they're in, e.g. "Your shift is 09:00 to 17:00". */
  doneNote?: string;
  /** The server has said yes. The tick is still on screen. */
  onSaved?: () => void;
  onDone: () => void;
  onClose: () => void;
  onUsePin?: () => void;
  onSetUp?: () => void;
}

/** The face check, full screen. It takes the pictures by itself: no buttons to find while you hold the phone. */
export function FaceCamera({ purpose, firstName, doneNote, onSaved, onDone, onClose, onUsePin, onSetUp }: FaceCameraProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const { view, step, hint, notice, progress, retry } = useFaceCheck(purpose, videoRef, ASPECT);
  const done = view.kind === "done";
  const stopped = view.kind === "stopped";

  useEffect(() => {
    if (!done) return;
    onSaved?.();
    const t = setTimeout(onDone, purpose === "clock-in" ? 2600 : 2000);
    return () => clearTimeout(t);
  }, [done, onDone, onSaved, purpose]);

  const title = view.kind === "starting" ? "Starting the camera" : view.kind === "checking" ? "Checking" : notice ? "Not quite" : PROMPT[step];
  const line = view.kind === "starting" ? "Allow the camera if your phone asks" : view.kind === "checking" ? "One second" : notice || hint;

  return (
    <ClockScreen label="Face check" onClose={onClose}>
      {/* Always mounted (just hidden) so the camera keeps its <video> when someone tries again */}
      <div className={cn("min-h-0 flex-1 flex-col items-center px-5", done || stopped ? "hidden" : "flex")}>
        <div className="min-h-[104px] text-center" aria-live="polite">
          <h2 className="font-brand text-[40px] font-extrabold leading-[1.02] sm:text-[48px]">{title}</h2>
          <p className={cn("mt-2 min-h-[28px] text-lg leading-snug", notice ? "text-[#FFC46B]" : "text-white/75")}>{line}</p>
        </div>

        <div className="relative mt-1 shrink-0" style={{ "--h": "min(54dvh, 470px, 108vw)", height: "var(--h)", width: `calc(var(--h) * ${ASPECT})` } as CSSProperties}>
          <video ref={videoRef} autoPlay playsInline muted className="absolute inset-[3.4%] h-[93.2%] w-[93.2%] -scale-x-100 bg-[#1B2150] object-cover" style={{ borderRadius: "50%" }} />
          <Ring step={step} progress={progress} tone={notice ? "warn" : "go"} busy={view.kind === "checking" || view.kind === "starting"} />
          {view.kind === "scan" && !notice && step !== "front" && <TurnArrows side={step} />}
        </div>

        <div className="mt-auto flex w-full max-w-sm flex-col items-center gap-3 py-4">
          {onUsePin && (
            <button type="button" onClick={onUsePin} className="inline-flex h-12 items-center gap-2 rounded-xl px-5 text-base font-semibold text-white/90 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#3DDC97]">
              <KeyRound className="h-5 w-5" /> {purpose === "set-up" ? "Use a PIN instead" : "Use your PIN instead"}
            </button>
          )}
          <p className="max-w-xs text-balance text-center text-sm leading-snug text-white/60">Your pictures are checked, then thrown away. We only keep numbers.</p>
        </div>
      </div>

      {done && (purpose === "clock-in"
        ? <Done at={view.attendance && cameInAt(view.attendance)} title={arrived(firstName, view.back)} note={doneNote} />
        : <Done title="That's your face saved" note={doneNote ?? "From now on it's look, turn, done."} />)}

      {stopped && (
        <Stopped title={view.title} text={view.text}>
          {view.code === "needs_setup" && onSetUp ? (
            <BigButton onClick={onSetUp}>Set up my face</BigButton>
          ) : view.code === "already_in" ? (
            <BigButton onClick={onDone}>OK</BigButton>
          ) : (
            view.code !== "blocked" && <BigButton onClick={retry}>Try again</BigButton>
          )}
          {onUsePin && view.code !== "already_in" && view.code !== "off_site" && <BigButton quiet onClick={onUsePin}>Use my PIN</BigButton>}
          <BigButton quiet onClick={onClose}>Close</BigButton>
        </Stopped>
      )}
    </ClockScreen>
  );
}

/** The boundary ring from the logo. It fills as you hold still, then on the side you turn to. */
function Ring({ step, progress, tone, busy }: { step: Step; progress: number; tone: "go" | "warn"; busy: boolean }) {
  const colour = tone === "warn" ? "#FFB23E" : "#3DDC97";
  const left = "M50 2 A48 62 0 0 0 50 126";
  const right = "M50 2 A48 62 0 0 1 50 126";
  const fill = (on: boolean) => ({ strokeDasharray: 100, strokeDashoffset: on ? 100 - progress * 100 : 100, opacity: on && progress > 0 ? 1 : 0, transition: "stroke-dashoffset 120ms linear" });
  return (
    <svg viewBox="0 0 100 128" className="absolute inset-0 h-full w-full" aria-hidden="true">
      <ellipse cx="50" cy="64" rx="48" ry="62" fill="none" stroke={tone === "warn" ? colour : "rgba(255,255,255,0.2)"} strokeWidth="2" />
      {busy ? (
        <ellipse className="fc-chase" cx="50" cy="64" rx="48" ry="62" fill="none" stroke={colour} strokeWidth="2.6" strokeLinecap="round" pathLength={100} strokeDasharray="22 78" />
      ) : (
        tone === "go" && (
          <g fill="none" stroke={colour} strokeWidth="3" strokeLinecap="round">
            <path d={left} pathLength={100} style={fill(step !== "right")} />
            <path d={right} pathLength={100} style={fill(step !== "left")} />
          </g>
        )
      )}
    </svg>
  );
}

function TurnArrows({ side }: { side: "left" | "right" }) {
  return (
    <svg viewBox="0 0 60 60" aria-hidden="true" className={cn("absolute top-1/2 h-[22%] -translate-y-1/2 drop-shadow-lg", side === "left" ? "left-[4%]" : "right-[4%] -scale-x-100")}>
      {[0, 1, 2].map((i) => (
        <path key={i} className="fc-arrow" style={{ animationDelay: `${(2 - i) * 140}ms` }} d={`M${20 + i * 14} 14 L${8 + i * 14} 30 L${20 + i * 14} 46`} fill="none" stroke="#3DDC97" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </svg>
  );
}
