import { useMemo, useState } from "react";
import { Link } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { needsCheck, plainNote } from "@shared/attendance";
import { apiRequest } from "@/lib/queryClient";
import { cleanError, fullName } from "@/lib/types";
import { addDays } from "@/lib/dates";
import { count, dateKeyOf, fullDate, hhmm, howLong, list, minuteOfDay } from "@/lib/format";
import type { ClockIn } from "@/lib/attendance";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Nothing, PageHead, Person, SectionTitle, Status, StepClock, type Tone } from "@/components/app/kit";
import { cn } from "@/lib/utils";
import { CardSheet, type CardOf } from "./card-sheet";
import { employeesOf, onRota, refreshHours, useHours, usePairs, useRota, useSites, useStaff, useUsualHours, type Cell, type RotaPerson, type Shift } from "./data";
import { ShiftSheet, type ShiftOf } from "./shift-sheet";
import { TimesSheet, type TimesOf } from "./times-sheet";
import { UsualHoursSheet } from "./usual-hours-sheet";
import { useNow } from "@/lib/now";
import { colourOf } from "@/lib/colour";
import type { Org } from "@/lib/session";
import { Shopfront } from "@/components/app/shopfront";

/** A stretch of the day at work, or on a break. to = null while it's still going. */
interface Spell { from: number; to: number | null; rest?: boolean }
interface Line { person: RotaPerson; date: string; cell: Cell; shift: Shift | null; spells: Spell[] }

const time = (t: string) => new Date(t).getTime();
/** A clock-in cut up by its breaks. */
function spellsOf(r: ClockIn): Spell[] {
  const spells: Spell[] = [];
  let from = time(r.clockInTime);
  for (const b of r.breaks) {
    spells.push({ from, to: time(b.from) }, { from: time(b.from), to: b.to ? time(b.to) : null, rest: true });
    if (!b.to) return spells;
    from = time(b.to);
  }
  return [...spells, { from, to: r.clockOutTime ? time(r.clockOutTime) : null }];
}

export function TodayPage({ org }: { org: Org }) {
  const now = useNow();
  const today = dateKeyOf(now);
  const yesterday = addDays(today, -1);
  const { data: staff } = useStaff();
  const { data: rota } = useRota(yesterday, today, true);
  const { data: records } = useHours(addDays(today, -14), today, true);
  const { data: usual } = useUsualHours();
  const [shift, setShift] = useState<ShiftOf | null>(null);
  const [times, setTimes] = useState<TimesOf | null>(null);
  const [card, setCard] = useState<CardOf | null>(null);
  const [week, setWeek] = useState<RotaPerson | null>(null);

  const lines = useMemo<Line[]>(() => {
    if (!rota) return [];
    const found: Line[] = [];
    for (const person of rota.employees) {
      for (const date of [yesterday, today]) {
        const cell = person.days[date];
        if (!cell || (!onRota(cell) && !cell.evaluation)) continue;
        const planned = onRota(cell);
        // Last night's shift stays up until it's over and they've gone
        if (date === yesterday && !cell.evaluation?.onShiftNow && !(planned?.overnight && new Date(planned.endsAt).getTime() > now)) continue;
        const spells = (records ?? []).filter((r) => r.userId === person.id && r.date === date).flatMap(spellsOf);
        found.push({ person, date, cell, shift: planned, spells });
      }
    }
    const begins = (l: Line) => (l.shift ? new Date(l.shift.startsAt).getTime() : l.spells[0]?.from ?? now);
    return found.sort((a, b) => begins(a) - begins(b) || a.person.firstName.localeCompare(b.person.firstName));
  }, [rota, records, now, today, yesterday]);

  if (!rota || !staff || !records) return <Skeleton className="h-[60vh] w-full" />;

  const flagged = records.filter((r) => needsCheck(r.notes)).reverse();
  const nobody = employeesOf(staff).length === 0;

  return (
    <>
      <PageHead title={nobody ? "Let's get you open" : headline(lines)} text={nobody ? "Three things, about ten minutes, and your team can clock in." : `${fullDate(today)}. ${summary(lines)}`}>
        <Shopfront name={org.name} colour={colourOf(org)} logoUrl={org.logoUrl} className="-mb-5 hidden !w-60 lg:block" />
      </PageHead>
      <FirstSteps />
      {!nobody && (lines.length ? (
        <Timeline lines={lines} now={now} onOpen={(l) => setShift({ person: l.person, date: l.date, cell: l.cell })} />
      ) : (
        <Nothing className="mt-8" title="A quiet one" text="Nobody's on the rota today, and nobody has clocked in."><Button asChild variant="outline"><Link href="/rota">Open the rota</Link></Button></Nothing>
      ))}

      {flagged.length > 0 && (
        <section className="mt-14">
          <SectionTitle>Worth a look</SectionTitle>
          <p className="mt-2 text-base text-muted-foreground">Clock-ins from the last two weeks that might be wrong.</p>
          <ul className="mt-4 border-t-2 border-foreground">
            {flagged.map((r) => <Flag key={r.id} record={r} person={staff.find((u) => u.id === r.userId)} onChange={(person) => setTimes({ person, record: r })} />)}
          </ul>
        </section>
      )}

      {shift && (
        <ShiftSheet
          of={shift}
          onClose={() => setShift(null)}
          onHours={() => { setWeek(rota.employees.find((p) => p.id === shift.person.id) ?? null); setShift(null); }}
          onTimes={() => {
            const ev = shift.cell?.evaluation;
            if (ev?.clockInAt) setCard({ person: shift.person, from: shift.date, to: shift.date });
            else setTimes({ person: shift.person, date: shift.date, start: shift.cell?.shift?.startTime });
            setShift(null);
          }}
        />
      )}
      {times && <TimesSheet of={times} onClose={() => setTimes(null)} />}
      {card && <CardSheet of={card} onClose={() => setCard(null)} />}
      {week && <UsualHoursSheet person={week} usual={usual?.contracts[week.id]} onClose={() => setWeek(null)} />}
    </>
  );
}

const is = (l: Line, status: string) => l.cell.evaluation?.status === status;
const inNow = (l: Line) => !!l.cell.evaluation?.onShiftNow;
const resting = (l: Line) => !!l.cell.evaluation?.onBreakSince;

/** What a manager would say if you asked them how it's going. */
function headline(lines: Line[]) {
  const missing = lines.filter((l) => is(l, "no_show"));
  const here = lines.filter(inNow);
  const toCome = lines.filter((l) => is(l, "upcoming"));
  if (missing.length === 1) return `${missing[0].person.firstName} hasn't turned up`;
  if (missing.length === 2) return `${list(missing.map((l) => l.person.firstName))} haven't turned up`;
  if (missing.length > 2) return `${missing.length} people haven't turned up`;
  if (here.length && toCome.length) return `${here.length} in, ${toCome.length} still to come`;
  if (here.length) return here.length === 1 ? `Just ${here[0].person.firstName} in` : `Everyone's in`;
  if (toCome.length) return `First in at ${toCome[0].shift!.startTime}`;
  if (lines.length) return "All done for today";
  return "Nobody's on today";
}
function summary(lines: Line[]) {
  const planned = lines.filter((l) => l.shift).length;
  const bits = [
    [lines.filter(inNow).length, "in now"],
    [lines.filter(resting).length, "on a break"],
    [lines.filter((l) => is(l, "late")).length, "came in late"],
    [lines.filter((l) => is(l, "upcoming")).length, "still to come"],
  ].filter(([n]) => n).map(([n, what]) => `${n} ${what}`);
  return `${planned ? `${count(planned, "person", "people")} on the rota` : "Nobody on the rota"}${bits.length ? `: ${bits.join(", ")}` : ""}.`;
}

function statusOf(l: Line, now: number): { tone: Tone; text: string; more?: string } {
  const e = l.cell.evaluation;
  if (!e) return { tone: "quiet", text: `Starts ${l.shift?.startTime}` };
  if (e.status === "upcoming") return { tone: "quiet", text: `Starts ${l.shift!.startTime}` };
  if (e.status === "no_show") {
    const late = Math.round((now - new Date(l.shift!.startsAt).getTime()) / 60_000);
    return now > new Date(l.shift!.endsAt).getTime() ? { tone: "missing", text: "Didn't come in" } : { tone: "missing", text: "Not here", more: `Due ${howLong(late)} ago` };
  }
  const lateBy = e.lateMinutes > 0 ? `${howLong(e.lateMinutes)} late` : "";
  if (e.onBreakSince) return { tone: "waiting", text: "On a break", more: `Since ${hhmm(e.onBreakSince)}` };
  if (e.onShiftNow) return { tone: lateBy ? "late" : "good", text: lateBy || "In", more: `Since ${hhmm(e.clockInAt!)}${l.shift ? "" : ", not on the rota"}` };
  return { tone: lateBy ? "late" : "quiet", text: lateBy || "Finished", more: `Worked ${howLong(e.workedMinutes)}` };
}

const HOUR = 3600_000;

/** The day as it's going: what was planned, who's in, and where now is. */
function Timeline({ lines, now, onOpen }: { lines: Line[]; now: number; onOpen: (l: Line) => void }) {
  const marks = lines.flatMap((l) => [...(l.shift ? [new Date(l.shift.startsAt).getTime(), new Date(l.shift.endsAt).getTime()] : []), ...l.spells.flatMap((s) => [s.from, s.to ?? now])]);
  const toHour = (t: number) => t - (minuteOfDay(t) % 60) * 60_000 - (t % 60_000);
  const from = toHour(Math.min(...marks));
  const to = Math.max(toHour(Math.max(...marks) - 1) + HOUR, from + 4 * HOUR);
  const at = (t: number) => `${((Math.min(to, Math.max(from, t)) - from) / (to - from)) * 100}%`;
  const wide = (a: number, b: number) => `${(Math.max(0, Math.min(to, b) - Math.max(from, a)) / (to - from)) * 100}%`;
  const hours = Math.round((to - from) / HOUR);
  const step = hours > 14 ? 3 : hours > 7 ? 2 : 1;
  const ticks = Array.from({ length: Math.floor(hours / step) + 1 }, (_, i) => from + i * step * HOUR);
  const showNow = now >= from && now <= to;

  return (
    <section aria-label="Today's shifts" className="mt-8">
      <div className="grid lg:grid-cols-[230px_minmax(0,1fr)_190px] lg:gap-x-6">
        <div aria-hidden className="relative h-8 lg:col-start-2">
          {ticks.map((t, i) => {
            const gap = showNow ? Math.abs(t - now) / (to - from) : 1;
            return (
              <span key={t} className={cn("absolute top-0 font-brand text-lg font-bold leading-none tabular-nums text-muted-foreground", i === 0 ? "" : t === to ? "-translate-x-full" : "-translate-x-1/2", gap < 0.045 ? "opacity-0" : gap < 0.13 && "max-lg:opacity-0")} style={{ left: at(t) }}>{hhmm(t)}</span>
            );
          })}
          {showNow && <span className="absolute -top-1 -translate-x-1/2 rounded-md bg-foreground px-1.5 py-1 font-brand text-lg font-extrabold leading-none tabular-nums text-background" style={{ left: `clamp(24px, ${at(now)}, calc(100% - 24px))` }}>{hhmm(now)}</span>}
        </div>
      </div>
      <ul className="border-t-2 border-foreground">
        {lines.map((l) => {
          const s = statusOf(l, now);
          const start = l.shift && new Date(l.shift.startsAt).getTime();
          const end = l.shift && new Date(l.shift.endsAt).getTime();
          const first = l.spells[0]?.from;
          const gapTo = is(l, "no_show") ? Math.min(now, end!) : is(l, "late") ? first : null;
          return (
            <li key={`${l.person.id}-${l.date}`} className="border-b border-border">
              <button type="button" onClick={() => onOpen(l)} className="group grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2.5 py-3.5 text-left hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:grid-cols-[230px_minmax(0,1fr)_190px] lg:gap-x-6 lg:py-3">
                <span className="flex min-w-0 items-center gap-3">
                  <Person name={fullName(l.person)} id={l.person.id} />
                  <span className="min-w-0">
                    <span className="block truncate text-[17px] font-semibold leading-tight">{fullName(l.person)}</span>
                    <span className="block text-[15px] text-muted-foreground">{l.shift ? `${l.shift.startTime} to ${l.shift.endTime}` : "Not on the rota"}</span>
                  </span>
                </span>
                <span className="order-2 flex flex-col items-end gap-0.5 lg:order-3 lg:items-start">
                  <Status tone={s.tone}>{s.text}</Status>
                  {s.more && <span className="text-sm text-muted-foreground">{s.more}</span>}
                </span>
                <span aria-hidden className="relative order-3 col-span-2 block h-9 lg:order-2 lg:col-span-1">
                  {ticks.map((t) => <span key={t} className="absolute inset-y-[-0.9rem] w-px bg-border/70 max-lg:inset-y-0" style={{ left: at(t) }} />)}
                  {start && end && <span className="absolute inset-y-1 rounded-lg border-2 border-input bg-card" style={{ left: at(start), width: wide(start, end) }} />}
                  {gapTo && start && gapTo > start && <span className="absolute inset-y-1 rounded-l-lg" style={{ left: at(start), width: wide(start, gapTo), backgroundImage: `repeating-linear-gradient(-45deg, hsl(var(--${is(l, "late") ? "lp-late" : "destructive"}) / 0.85) 0 3px, transparent 3px 8px)` }} />}
                  {l.spells.map((sp) => <span key={sp.from} className={cn("absolute", sp.rest ? "inset-y-[0.95rem] bg-info/60" : cn("inset-y-1 rounded-lg", sp.to && !inNow(l) ? "bg-[#3DDC97]/45" : "bg-[#3DDC97]", !sp.to && "rounded-r-none"))} style={{ left: at(sp.from), width: `max(6px, ${wide(sp.from, sp.to ?? now)})` }} />)}
                  {showNow && <span className="absolute inset-y-[-0.9rem] w-0.5 -translate-x-1/2 bg-foreground max-lg:inset-y-0" style={{ left: at(now) }} />}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Flag({ record, person, onChange }: { record: ClockIn; person?: { id: number; firstName: string; lastName: string }; onChange: (p: { id: number; firstName: string }) => void }) {
  const { toast } = useToast();
  const ok = useMutation({
    mutationFn: () => apiRequest(`/api/attendance/${record.id}/ok`, { method: "POST" }),
    onSuccess: () => { refreshHours(); toast({ title: "Marked as right" }); },
    onError: (e) => toast({ title: "That didn't save", description: cleanError(e), variant: "destructive" }),
  });
  if (!person) return null;
  return (
    <li className="flex flex-col gap-3 border-b border-border py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-8">
      <div className="flex min-w-0 gap-3.5">
        <Person name={fullName(person)} id={person.id} />
        <div className="min-w-0">
          <p className="text-[17px] font-semibold leading-snug">{person.firstName}, {fullDate(record.date)}, {hhmm(record.clockInTime)} to {record.clockOutTime ? hhmm(record.clockOutTime) : "now"}</p>
          <p className="mt-0.5 text-[15px] text-muted-foreground">{plainNote(record.notes)}</p>
        </div>
      </div>
      <div className="flex shrink-0 gap-2">
        <Button variant="outline" disabled={ok.isPending} onClick={() => ok.mutate()}>It's right</Button>
        <Button variant="outline" onClick={() => onChange(person)}>Change it</Button>
      </div>
    </li>
  );
}

/** What's left before anyone can clock in. Goes away by itself once it's done. */
function FirstSteps() {
  const { data: staff } = useStaff();
  const { data: sites } = useSites();
  const { data: pairs } = usePairs();
  const { data: usual } = useUsualHours();
  if (!staff || !sites || !usual || !pairs) return null;
  const people = employeesOf(staff);
  const steps = [
    { done: sites.length > 0, title: "Mark where people work", text: "Your postcode and how far the boundary goes, so nobody can clock in from the bus stop.", href: "/sites?new=1", action: "Add your first site" },
    { done: people.length > 0, title: "Add your team", text: "A name and an email each. They get a link to set themselves up on their own phone.", href: "/staff?new=1", action: "Add someone" },
    { done: Object.keys(usual.contracts).length > 0, title: "Put their usual hours in", text: "Once, and the rota fills itself every week. It's how we know who's late.", href: "/rota", action: "Open the rota" },
  ];
  if (steps.every((s) => s.done)) return null;
  const next = steps.findIndex((s) => !s.done);
  return (
    <ol className="mt-8 border-t-2 border-foreground">
      {steps.map((s, i) => (
        <li key={s.title} className="flex flex-col gap-4 border-b border-border py-5 sm:flex-row sm:items-center sm:justify-between sm:gap-8">
          <div className="flex gap-4">
            <StepClock done={s.done} className="h-12 w-12" />
            <div>
              <p className={cn("font-brand text-[1.7rem] font-extrabold leading-none", s.done && "text-muted-foreground")}>{s.title}</p>
              <p className="mt-1.5 max-w-xl text-base leading-relaxed text-muted-foreground">{s.done ? "Done." : s.text}</p>
            </div>
          </div>
          {!s.done && <Button asChild variant={i === next ? "default" : "outline"} className="h-12 shrink-0"><Link href={s.href}>{s.action}</Link></Button>}
        </li>
      ))}
    </ol>
  );
}
