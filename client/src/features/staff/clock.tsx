import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { ScanFace, Grip, LogOut } from "lucide-react";
import type { SafeUser } from "@/lib/types";
import type { Org } from "@/lib/session";
import { refresh } from "@/lib/session";
import { ApiError, apiRequest } from "@/lib/queryClient";
import { getUserLocation } from "@/lib/geo";
import { cleanError } from "@/lib/types";
import { dateKeyOf, fullDate, hhmm, howLong, longDay } from "@/lib/format";
import { addDays } from "@/lib/dates";
import { useNow } from "@/lib/now";
import { minutesOf, totalMinutes, type ClockIn } from "@/lib/attendance";
import { useToast } from "@/hooks/use-toast";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Notice } from "@/components/app/kit";
import { Houses } from "@/components/app/street";
import { ClockScreen, Done } from "@/components/face/clock-screen";
import { PinClockIn } from "@/components/face/pin-screen";
import { cn } from "@/lib/utils";
import { MY_HOURS, MY_SHIFTS, TODAY, useMyShifts, useMySites, useToday, working, type Shift, type ShiftDay } from "./data";

const openCamera = () => import("@/components/face/face-camera");
const FaceCamera = lazy(() => openCamera().then((m) => ({ default: m.FaceCamera })));

type Open = "face" | "pin" | "leave" | null;

/** The screen staff open the app for. One big button, and what it will do. */
export function ClockTab({ user, org, onSetUpFace }: { user: SafeUser; org: Org; onSetUpFace: () => void }) {
  const now = useNow();
  const { toast } = useToast();
  const { data: today, isLoading } = useToday();
  const { data: rota } = useMyShifts();
  const { data: sites } = useMySites();
  const [open, setOpen] = useState<Open>(null);
  const [leaving, setLeaving] = useState(false);
  const [left, setLeft] = useState<{ at: string; minutes: number } | null>(null);

  // Fetch the camera screen and the face tracker while they read this one, so the camera opens at once
  useEffect(() => {
    if (!user.faceRegistered) return;
    const t = setTimeout(() => { openCamera(); import("@/lib/face/tracker").then((m) => m.loadFaceTracker()).catch(() => undefined); }, 400);
    return () => clearTimeout(t);
  }, [user.faceRegistered]);

  const reload = useCallback(() => refresh(TODAY, MY_HOURS, MY_SHIFTS), []);
  const finished = useCallback(() => { setOpen(null); reload(); }, [reload]);
  const close = useCallback(() => setOpen(null), []);

  const day = rota?.days.find((d) => d.date === dateKeyOf(now));
  const shift = working(day);
  const site = sites?.find((s) => s.id === shift?.locationId)?.name ?? (sites?.length === 1 ? sites[0].name : undefined);
  const active = today?.activeRecord ?? null;

  const leave = async () => {
    setLeaving(true);
    try {
      // Leaving always works. The place is only a note for the manager, so don't make anyone wait for it.
      const location = await getUserLocation(5000);
      const record: ClockIn = await apiRequest("/api/clock-out", { method: "POST", body: { location } });
      navigator.vibrate?.([30, 60, 30]);
      setOpen(null);
      setLeft({ at: record.clockOutTime!, minutes: minutesOf(record) });
      reload();
    } catch (e) {
      setOpen(null);
      toast({ title: "You're still clocked in", description: e instanceof ApiError ? cleanError(e) : "No connection. Check your signal and try again.", variant: "destructive" });
      reload();
    } finally {
      setLeaving(false);
    }
  };

  useEffect(() => {
    if (!left) return;
    const t = setTimeout(() => setLeft(null), 2800);
    return () => clearTimeout(t);
  }, [left]);

  const useFace = user.faceRegistered;
  const start = () => { navigator.vibrate?.(12); setOpen(active ? "leave" : useFace ? "face" : "pin"); };
  const doneNote = shift ? `Your shift finishes at ${shift.endTime}` : undefined;

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col text-center">
      <div aria-hidden className="lp-sky fixed inset-0 -z-10">
        <Houses className="bottom-[calc(4rem+env(safe-area-inset-bottom))] h-[21dvh] md:bottom-0 md:h-[34dvh] [@media(max-height:560px)]:hidden" />
      </div>
      {today?.hasForgottenClockOut && (
        <Notice className="mb-4 text-left">It looks like you forgot to clock out last time. Tell your manager when you finished and they can put it right.</Notice>
      )}

      <div className="pt-1">
        <p className="text-base font-medium text-muted-foreground">{fullDate(dateKeyOf(now))}</p>
        <p className="mt-2.5 font-brand text-[clamp(5.5rem,30vw,8.75rem)] font-extrabold leading-[0.8] tabular-nums tracking-[-0.02em]">
          {hhmm(now)}
        </p>
        <p className="mx-auto mt-5 min-h-[3.2rem] max-w-sm text-balance text-lg leading-snug [&_b]:whitespace-nowrap">
          {!isLoading && <Line active={active} records={today?.records ?? []} shift={shift} day={day} days={rota?.days} site={site} now={now} name={user.firstName} />}
        </p>
      </div>

      <div className="flex flex-1 flex-col items-center justify-center py-3">
        <button
          type="button"
          onClick={start}
          disabled={isLoading}
          className="group relative grid h-[clamp(196px,31dvh,264px)] w-[clamp(196px,31dvh,264px)] select-none place-items-center rounded-full focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/60 disabled:opacity-60"
        >
          <Boundary part={active ? shiftPart(active, shift, now) : null} />
          <span
            className={cn(
              "grid h-[82%] w-[82%] place-content-center justify-items-center gap-2 rounded-full transition-transform duration-150 group-active:scale-[0.95]",
              active ? "bg-foreground text-background" : "bg-[#3DDC97] text-[#0E1330]",
            )}
          >
            {active ? <LogOut className="h-9 w-9" /> : useFace ? <ScanFace className="h-11 w-11" strokeWidth={1.8} /> : <Grip className="h-9 w-9" />}
            <span className="font-brand text-[2.35rem] font-extrabold leading-none">{active ? "Clock out" : "Clock in"}</span>
          </span>
        </button>

        <div className="mt-3 flex h-12 items-center">
          {!active && useFace && user.pinEnabled && (
            <button type="button" onClick={() => setOpen("pin")} className="h-12 rounded-xl px-5 text-base font-semibold underline decoration-2 underline-offset-4 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              Use your PIN instead
            </button>
          )}
          {active && <p className="text-lg"><b>{howLong(minutesOf(active))}</b> so far</p>}
        </div>
      </div>

      {open === "face" && (
        <Suspense fallback={<ClockScreen label="Face check" onClose={close}><span /></ClockScreen>}>
          <FaceCamera purpose="clock-in" firstName={user.firstName} doneNote={doneNote} onDone={finished} onClose={close} onUsePin={user.pinEnabled ? () => setOpen("pin") : undefined} onSetUp={() => { setOpen(null); onSetUpFace(); }} />
        </Suspense>
      )}
      {open === "pin" && <PinClockIn firstName={user.firstName} doneNote={doneNote} onDone={finished} onClose={close} />}
      <ConfirmDialog
        open={open === "leave"}
        onOpenChange={(o) => !o && !leaving && setOpen(null)}
        title={`Clock out at ${hhmm(now)}?`}
        description={active ? `You clocked in at ${hhmm(active.clockInTime)}, so that's ${howLong(minutesOf(active))}.` : undefined}
        confirmLabel="Clock out"
        cancelLabel="Keep working"
        pending={leaving}
        onConfirm={leave}
      />
      {left && (
        <ClockScreen label="Clocked out" onClose={() => setLeft(null)}>
          <Done at={left.at} title={`That's you done, ${user.firstName}`} note={`${howLong(left.minutes)} on the clock at ${org.name}`} />
        </ClockScreen>
      )}
    </div>
  );
}

interface LineProps { active: ClockIn | null; records: ClockIn[]; shift: Shift | null; day?: ShiftDay; days?: ShiftDay[]; site?: string; now: number; name: string }

/** The one sentence that matters right now. */
function Line({ active, records, shift, day, days, site, now, name }: LineProps) {
  const at = site ? ` at ${site}` : "";
  if (active) {
    const ends = shift && new Date(shift.endsAt).getTime();
    return (
      <>
        You're in, {name}. {ends ? (now < ends ? <>Your shift finishes at <b>{shift!.endTime}</b>.</> : <>Your shift finished at <b>{shift!.endTime}</b>.</>) : <>You clocked in at <b>{hhmm(active.clockInTime)}</b>.</>}
      </>
    );
  }
  if (records.length > 0 && (!shift || now > new Date(shift.endsAt).getTime() - 30 * 60_000)) return <>You're done for today. You worked <b>{howLong(totalMinutes(records))}</b>.</>;
  if (shift) {
    const begins = new Date(shift.startsAt).getTime();
    const ended = now > new Date(shift.endsAt).getTime();
    if (records.length > 0) return <>You're on a break. Your shift finishes at <b>{shift.endTime}</b>.</>;
    if (ended) return <>Your shift was <b>{shift.startTime} to {shift.endTime}</b>{at}.</>;
    if (now > begins) return <>Your shift started at <b>{shift.startTime}</b>{at}. It finishes at <b>{shift.endTime}</b>.</>;
    return <>Your shift is <b>{shift.startTime} to {shift.endTime}</b>{at}.</>;
  }
  if (day?.shift?.status === "cancelled") return <>Today's shift has been cancelled.</>;
  const next = days?.find((d) => d.date > dateKeyOf(now) && working(d));
  if (next) {
    const s = working(next)!;
    const when = next.date === addDays(dateKeyOf(now), 1) ? "tomorrow" : next.date <= addDays(dateKeyOf(now), 6) ? longDay(next.date) : fullDate(next.date);
    return <>You're not on the rota today. Next up is {when}, <b>{s.startTime} to {s.endTime}</b>.</>;
  }
  return <>Hello, {name}. There's no shift down for you today, but you can still clock in{at}.</>;
}

/** How far through the shift they are, from 0 to 1. */
function shiftPart(active: ClockIn, shift: Shift | null, now: number) {
  const from = new Date(active.clockInTime).getTime();
  const to = shift ? new Date(shift.endsAt).getTime() : from + 8 * 3600_000;
  return Math.min(1, Math.max(0.02, (now - from) / Math.max(60_000, to - from)));
}

/** The green boundary around the button. Once they're in, it fills up as the shift goes by. */
const Boundary = ({ part }: { part: number | null }) => (
  <svg viewBox="0 0 100 100" aria-hidden className="absolute inset-0 h-full w-full -rotate-90">
    <circle cx="50" cy="50" r="47.6" fill="none" className={part === null ? "stroke-[#3DDC97]" : "stroke-border"} strokeWidth="2.6" />
    {part !== null && <circle cx="50" cy="50" r="47.6" fill="none" stroke="#3DDC97" strokeWidth="3.4" strokeLinecap="round" pathLength={100} strokeDasharray={`${part * 100} 100`} />}
  </svg>
);
