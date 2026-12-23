import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { ClockIn } from "@/lib/attendance";
import { getUserLocation } from "@/lib/geo";
import { WHY_NOT, howToFix } from "@/components/face/clock-screen";
import { FaceFollower, loadFaceTracker, takePicture, type Track } from "./tracker";

export type Purpose = "clock-in" | "set-up";
export type Step = "front" | "left" | "right";

export type FaceView =
  | { kind: "starting" }
  | { kind: "scan" }
  | { kind: "checking" }
  | { kind: "done"; attendance?: Arrival; back?: boolean }
  | { kind: "stopped"; code: string; title: string; text: string };

type Arrival = Pick<ClockIn, "clockInTime" | "breaks">;

interface Reply {
  ok: boolean;
  next?: Step;
  done?: boolean;
  attendance?: Arrival;
  /** They were on a break, and this brought them back. */
  back?: boolean;
  problem?: string;
  message?: string;
  restart?: boolean;
}

/**
 * What the guide asks for. Slightly stricter than the server, so a picture that looks right here passes there.
 * `turned` counts from wherever the head was in the straight picture, so it's the same effort to either side.
 * `still` is how far it may move from one look to the next: a moving head makes a blurred picture. Nobody is kept waiting longer than `patience`.
 */
const GUIDE = { still: 0.045, patience: 450, minWidth: 0.27, maxWidth: 0.74, offCentre: 0.17, straight: 0.24, turned: 0.39, sideways: 0.25, tooFar: 0.8, dark: 50, hold: 420 };

class Stopped extends Error {
  constructor(public code: string, public title: string, public text: string) { super(title); }
}

const cameraProblem = (e: unknown): Stopped => {
  const name = (e as { name?: string })?.name;
  if (name === "NotAllowedError" || name === "SecurityError") {
    return new Stopped("camera_blocked", "Your camera is switched off for this page", "Allow the camera for this site, then try again. On iPhone: tap the page menu next to the address, then Website Settings, then Camera.");
  }
  if (name === "NotReadableError" || name === "AbortError") return new Stopped("camera_busy", "Another app is using the camera", "Close it, then try again.");
  return new Stopped("no_camera", "We can't find a camera", "Use a phone or a device with a front camera, or clock in with your PIN.");
};

/** Runs the whole check: camera, guidance, taking the pictures at the right moment, and the server's answers. */
export function useFaceCheck(purpose: Purpose, videoRef: RefObject<HTMLVideoElement>, windowAspect: number) {
  const [attempt, setAttempt] = useState(0);
  const [view, setView] = useState<FaceView>({ kind: "starting" });
  const [step, setStep] = useState<Step>("front");
  const [hint, setHint] = useState("");
  const [notice, setNotice] = useState("");
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let alive = true;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const abort = new AbortController();

    let index = 0;
    let steps: Step[] = ["front"];
    let epoch = 0;
    let misses = 0;
    let heldSince = 0;
    let straightTurn = 0;
    let lastTurn = 0;
    let pausedUntil = 0;
    let busy = false;
    let session: Promise<{ id: string; steps: Step[] }>;

    setView({ kind: "starting" });
    setStep("front");
    setNotice("");
    setProgress(0);

    const stop = (e: unknown) => {
      if (!alive) return;
      alive = false;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
      const s = e instanceof Stopped ? e : new Stopped("error", "The face check couldn't start", "Check your connection and try again.");
      if (!(e instanceof Stopped)) console.error("[face]", e);
      setView({ kind: "stopped", code: s.code, title: s.title, text: s.text });
    };

    const openSession = async () => {
      const location = purpose === "clock-in" ? await getUserLocation() : undefined;
      const res = await fetch("/api/face/start", {
        method: "POST", credentials: "include", signal: abort.signal,
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ purpose, location }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Stopped(body.code ?? String(res.status), TITLES[body.code as string] ?? "You can't clock in right now", (body.message ?? "Try again in a moment.") + howToFix(body.code));
      return body as { id: string; steps: Step[] };
    };

    const begin = () => {
      index = 0;
      heldSince = 0;
      steps = ["front"];
      setStep("front");
      setProgress(0);
      session = openSession();
      session.then((s) => { if (alive) steps = s.steps; }).catch(stop);
    };

    const goTo = (i: number) => {
      index = i;
      heldSince = 0;
      setProgress(0);
      setHint("");
      if (steps[i]) setStep(steps[i]);
    };

    /** Show what went wrong for a moment, then carry on from the right place. */
    const problem = (message: string, then: () => void, ms = 1700) => {
      epoch++;
      setView({ kind: "scan" });
      setNotice(message);
      setProgress(0);
      pausedUntil = Date.now() + ms;
      setTimeout(() => { if (alive) { setNotice(""); then(); } }, ms);
    };

    const send = async (s: Step, picture: Blob) => {
      const mine = epoch;
      try {
        const { id } = await session;
        const res = await fetch(`/api/face/picture/${id}/${s}`, { method: "POST", credentials: "include", signal: abort.signal, headers: { "Content-Type": "image/jpeg" }, body: picture });
        const reply = (await res.json().catch(() => ({ ok: false, restart: true }))) as Reply;
        if (!alive || mine !== epoch) return;
        if (res.status === 429) throw new Stopped("blocked", "Too many tries", reply.message ?? "Wait a few minutes, or use your PIN.");
        if (reply.ok) {
          if (reply.done) finish(reply);
          return;
        }
        const message = reply.message ?? "That didn't work. Let's try again.";
        if (!reply.restart) return problem(message, () => goTo(Math.max(0, steps.indexOf(s))));
        if (reply.problem !== "expired") misses++;
        if (misses >= 3) throw new Stopped(reply.problem ?? "no_match", TITLES[reply.problem ?? ""] ?? "That didn't work", `${message} Try again somewhere brighter, or use your PIN.`);
        problem(message, begin, 2200);
      } catch (e) {
        if (alive && mine === epoch && (e as { name?: string })?.name !== "AbortError") stop(e);
      }
    };

    const finish = (reply: Reply) => {
      alive = false;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
      navigator.vibrate?.([30, 60, 30]);
      setProgress(1);
      setView({ kind: "done", attendance: reply.attendance, back: reply.back });
    };

    const capture = async (video: HTMLVideoElement) => {
      busy = true;
      const s = steps[index];
      try {
        const picture = await takePicture(video);
        navigator.vibrate?.(20);
        void send(s, picture);
        if (s === "front") {
          // The side to turn to comes with the session, which may still be waiting for the phone's location
          const slow = setTimeout(() => { if (alive && purpose === "clock-in") setHint("Checking where you are"); }, 500);
          await session.finally(() => clearTimeout(slow));
        }
        if (!alive) return;
        if (index + 1 < steps.length) goTo(index + 1);
        else { index++; setProgress(1); setView({ kind: "checking" }); }
      } catch { /* a failed session has already stopped the check */ } finally {
        busy = false;
      }
    };

    /** What's in the way right now, if anything. The camera picture is wider than the window it's shown in. */
    const guide = (t: Track | null, video: HTMLVideoElement): string => {
      if (!t) return "Put your face in the ring";
      if (t.faces > 1) return "One person at a time, please";
      const aspect = video.videoWidth / video.videoHeight;
      const shown = Math.min(1, windowAspect / aspect); // share of the picture's width you can see
      const width = t.w / shown;
      if (width < GUIDE.minWidth) return "Come a little closer";
      if (width > GUIDE.maxWidth) return "Move back a little";
      const cx = (t.x + t.w / 2 - 0.5) / shown;
      const cy = t.y + t.h / 2 - 0.5;
      if (Math.abs(cx) > GUIDE.offCentre || Math.abs(cy) > GUIDE.offCentre) return "Put your face in the middle";
      if (t.light < GUIDE.dark) return "Find a bit more light";
      return "";
    };

    const look = (video: HTMLVideoElement, t: Track | null) => {
      const now = Date.now();
      if (now < pausedUntil || busy || index >= steps.length) return;
      const want = steps[index];
      const issue = guide(t, video);
      if (want === "front") {
        const text = issue || (Math.abs(t!.turn) > GUIDE.straight || Math.abs(t!.roll) > 25 ? "Look straight at the camera" : "");
        if (text) { heldSince = 0; setHint(text); setProgress(0); return; }
        if (!heldSince) heldSince = now;
        setHint("Hold still");
        setProgress(Math.min(1, (now - heldSince) / GUIDE.hold));
        if (now - heldSince >= GUIDE.hold) { straightTurn = t!.turn; void capture(video); }
        return;
      }
      if (!t) { setHint("Keep your face in the ring"); setProgress(0); heldSince = 0; return; }
      const way = want === "left" ? 1 : -1;
      const moved = (t.turn - straightTurn) * way;
      const still = Math.abs(t.turn - lastTurn) < GUIDE.still;
      lastTurn = t.turn;
      const share = Math.min(moved / GUIDE.turned, (t.turn * way) / GUIDE.sideways);
      const tooFar = moved > 0 && Math.abs(t.turn) > GUIDE.tooFar;
      setProgress(Math.max(0, Math.min(1, share)));
      setHint(moved < -0.16 ? "The other way" : tooFar ? "Not that far" : share >= 1 ? "Hold it there" : moved > 0.14 ? "A bit more" : "");
      if (share < 1 || tooFar) { heldSince = 0; return; }
      if (!heldSince) { heldSince = now; return; }
      if (still || now - heldSince > GUIDE.patience) void capture(video);
    };

    (async () => {
      begin();
      const tracker = loadFaceTracker();
      const video = videoRef.current;
      if (!navigator.mediaDevices?.getUserMedia || !video) throw cameraProblem(null);
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 960 } } });
      } catch (e) { throw cameraProblem(e); }
      if (!alive) { stream.getTracks().forEach((t) => t.stop()); return; }
      video.srcObject = stream;
      await video.play().catch(() => undefined);
      const module = await tracker;
      if (!alive) return;
      setView({ kind: "scan" });
      const follower = new FaceFollower(module);
      const tick = () => {
        if (!alive) return;
        const t0 = performance.now();
        if (!document.hidden && video.readyState >= 2) {
          try { look(video, follower.look(video)); } catch (e) { return stop(e); }
        }
        timer = setTimeout(tick, Math.max(16, 60 - (performance.now() - t0)));
      };
      tick();
    })().catch(stop);

    return () => {
      alive = false;
      abort.abort();
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [attempt, purpose, videoRef, windowAspect]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { view, step, hint, notice, progress, retry };
}

const TITLES: Record<string, string> = {
  ...WHY_NOT,
  needs_consent: "One thing first",
  off: "Faces aren't used here",
  needs_setup: "Set up your face first",
  no_match: "We couldn't match your face",
  covered: "We couldn't see your whole face",
  picture: "It has to be you, in person",
};
