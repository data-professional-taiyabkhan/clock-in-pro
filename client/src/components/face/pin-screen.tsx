import { useCallback, useEffect, useRef, useState } from "react";
import { Delete } from "lucide-react";
import { DEMO } from "@shared/demo";
import { isEasyPin } from "@shared/pin";
import { ApiError, apiRequest } from "@/lib/queryClient";
import { getUserLocation } from "@/lib/geo";
import { useOrg } from "@/lib/session";
import { cleanError } from "@/lib/types";
import { cameInAt } from "@/lib/attendance";
import { cn } from "@/lib/utils";
import { BigButton, ClockScreen, Done, Stopped, WHY_NOT, arrived, howToFix } from "./clock-screen";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "back"];

function Pad({ title, text, error, value, onChange, action, busy, onSubmit }: { title: string; text: string; error: string; value: string; onChange: (v: string) => void; action: string; busy: boolean; onSubmit: () => void }) {
  const press = useCallback((key: string) => {
    if (busy) return;
    navigator.vibrate?.(8);
    onChange(key === "back" ? value.slice(0, -1) : (value + key).slice(0, 8));
  }, [busy, onChange, value]);

  // A laptop's own number keys work too
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") press("back");
      else if (e.key === "Enter" && value.length >= 4 && !busy) { e.preventDefault(); onSubmit(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onSubmit, press, value.length]);

  return (
    <div className="mx-auto flex w-full max-w-sm flex-1 flex-col px-6 pb-5">
      <div className="text-center" aria-live="polite">
        <h2 className="font-brand text-[40px] font-extrabold leading-[1.02]">{title}</h2>
        <p className={cn("mt-2 min-h-[54px] text-lg leading-snug", error ? "text-[#FFC46B]" : "text-white/75")}>{error || text}</p>
      </div>
      <div className="my-4 flex h-8 items-center justify-center gap-4" aria-label={`${value.length} numbers typed`}>
        {Array.from({ length: Math.max(4, value.length) }, (_, i) => (
          <span key={i} className={cn("h-4 w-4 rounded-full border-2 border-white/45 transition-transform", i < value.length && "scale-110 border-[#3DDC97] bg-[#3DDC97]")} />
        ))}
      </div>
      <div className="mt-auto grid grid-cols-3 gap-2.5">
        {KEYS.map((k, i) =>
          k === "" ? <span key="gap" /> : (
            <button
              key={k}
              type="button"
              onClick={() => press(k)}
              aria-label={k === "back" ? "Delete the last number" : k}
              className="grid h-[clamp(54px,9.4dvh,76px)] select-none place-items-center rounded-2xl bg-white/[0.07] font-brand text-[34px] font-bold leading-none active:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#3DDC97]"
            >
              {k === "back" ? <Delete className="h-7 w-7" /> : k}
            </button>
          ),
        )}
      </div>
      <BigButton className="mt-4" disabled={value.length < 4 || busy} onClick={onSubmit}>{busy ? "One second" : action}</BigButton>
    </div>
  );
}

const TITLES: Record<string, string> = { ...WHY_NOT, no_pin: "You haven't set a PIN yet" };

interface PinClockInProps {
  firstName?: string;
  doneNote?: string;
  /** They're on a break, so this brings them back. */
  back?: boolean;
  /** The server has said yes. The tick is still on screen. */
  onSaved?: () => void;
  onDone: () => void;
  onClose: () => void;
}

/** Clock in, or come back from a break, with a PIN. */
export function PinClockIn({ firstName, doneNote, back, onSaved, onDone, onClose }: PinClockInProps) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [stopped, setStopped] = useState<{ code: string; text: string } | null>(null);
  const [done, setDone] = useState<{ at: string; back: boolean } | null>(null);
  const { data: org } = useOrg();
  // Ask the phone where it is while they type, so there's no wait afterwards
  const where = useRef<ReturnType<typeof getUserLocation>>();
  useEffect(() => { where.current = getUserLocation(); }, []);

  useEffect(() => {
    if (!done) return;
    onSaved?.();
    const t = setTimeout(onDone, 2600);
    return () => clearTimeout(t);
  }, [done, onDone, onSaved]);

  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      const reply = await apiRequest("/api/clock-in/pin", { method: "POST", body: { pin, location: await where.current } });
      navigator.vibrate?.([30, 60, 30]);
      setDone({ at: cameInAt(reply.attendance), back: reply.back });
    } catch (e) {
      const code = e instanceof ApiError ? e.data?.code : undefined;
      setPin("");
      if (code && TITLES[code]) setStopped({ code, text: cleanError(e) + howToFix(code) });
      else setError(e instanceof ApiError ? (e.status === 429 ? "Too many wrong tries. Wait 10 minutes, then try again." : cleanError(e)) : "No connection. Check your signal and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ClockScreen label="Clock in with your PIN" onClose={onClose}>
      {done ? (
        <Done at={done.at} title={arrived(firstName, done.back)} note={doneNote} />
      ) : stopped ? (
        <Stopped title={TITLES[stopped.code]} text={stopped.text}>
          {stopped.code === "already_in" ? <BigButton onClick={onDone}>OK</BigButton> : stopped.code !== "no_pin" && <BigButton onClick={() => { where.current = getUserLocation(); setStopped(null); }}>Try again</BigButton>}
          <BigButton quiet onClick={onClose}>Close</BigButton>
        </Stopped>
      ) : (
        <Pad title="Your PIN" text={org?.demo ? `In the demo it's ${DEMO.pin}. Your own team would just look at the camera.` : back ? "Type it to end your break" : "Type it to clock in"} error={error} value={pin} onChange={(v) => { setPin(v); if (v) setError(""); }} action={back ? "I'm back" : "Clock in"} busy={busy} onSubmit={submit} />
      )}
    </ClockScreen>
  );
}

/** Choose a PIN: once, then once more. */
export function PinSetUp({ backup, onDone, onClose }: { backup?: boolean; onDone: () => void; onClose: () => void }) {
  const [first, setFirst] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(onDone, 1700);
    return () => clearTimeout(t);
  }, [saved, onDone]);

  const submit = async () => {
    setError("");
    if (!first) {
      if (isEasyPin(pin)) { setPin(""); return setError("That one's too easy to guess. Pick another."); }
      setFirst(pin);
      return setPin("");
    }
    if (pin !== first) {
      setFirst("");
      setPin("");
      return setError("Those two didn't match. Start again.");
    }
    setBusy(true);
    try {
      await apiRequest("/api/user/setup-pin", { method: "POST", body: { pin, confirmPin: pin } });
      setSaved(true);
    } catch (e) {
      setFirst("");
      setPin("");
      setError(cleanError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ClockScreen label="Choose a PIN" onClose={onClose}>
      {saved ? (
        <Done title="PIN saved" note={backup ? "Use it any time the camera won't play." : "You'll type it when you clock in."} />
      ) : (
        <Pad
          title={first ? "Once more" : "Choose a PIN"}
          text={first ? "Type the same numbers again" : backup ? "A spare way in, for days when the camera won't play" : "4 to 8 numbers only you know"}
          error={error}
          value={pin}
          onChange={(v) => { setPin(v); if (v) setError(""); }}
          action={first ? "Save my PIN" : "Next"}
          busy={busy}
          onSubmit={submit}
        />
      )}
    </ClockScreen>
  );
}
