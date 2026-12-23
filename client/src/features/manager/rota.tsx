import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { addDays, startOfWeek } from "@/lib/dates";
import { count, dateKeyOf, dayNumber, fullDate, hhmm, howLong, longDay, shortDay, span } from "@/lib/format";
import { fullName } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Nothing, PageHead, Person } from "@/components/app/kit";
import { cn } from "@/lib/utils";
import { CardSheet, type CardOf } from "./card-sheet";
import { onRota, useRota, useSites, useUsualHours, type Cell, type RotaPerson } from "./data";
import { ShiftSheet, shiftLength, type ShiftOf } from "./shift-sheet";
import { UsualHoursSheet } from "./usual-hours-sheet";

export function RotaPage() {
  const today = dateKeyOf(Date.now());
  const [monday, setMonday] = useState(() => startOfWeek(today));
  const [day, setDay] = useState(today);
  const { data: rota, isPlaceholderData } = useRota(monday, addDays(monday, 6));
  const { data: sites } = useSites();
  const { data: usual } = useUsualHours();
  const [shift, setShift] = useState<ShiftOf | null>(null);
  const [week, setWeek] = useState<RotaPerson | null>(null);
  const [card, setCard] = useState<CardOf | null>(null);

  const thisWeek = startOfWeek(today);
  const go = (weeks: number) => { const m = weeks === 0 ? thisWeek : addDays(monday, weeks * 7); setMonday(m); setDay(m === thisWeek ? today : m); };
  const name = monday === thisWeek ? "This week" : monday === addDays(thisWeek, 7) ? "Next week" : monday === addDays(thisWeek, -7) ? "Last week" : span(monday, addDays(monday, 6));

  if (!rota) return <Skeleton className="h-[60vh] w-full" />;
  const people = rota.employees;
  const siteName = (id?: number | null) => (sites && sites.length > 1 ? sites.find((s) => s.id === id)?.name : undefined);
  const planned = (p: RotaPerson) => rota.days.reduce((sum, d) => { const s = onRota(p.days[d]); return s ? sum + shiftLength(s.startTime, s.endTime) : sum; }, 0);
  const total = people.reduce((sum, p) => sum + planned(p), 0);
  const open = (person: RotaPerson, date: string) => setShift({ person, date, cell: person.days[date] ?? null });
  const shifts = people.reduce((n, p) => n + rota.days.filter((d) => onRota(p.days[d])).length, 0);

  return (
    <>
      <PageHead title={name} text={people.length ? `${monday === thisWeek || name.includes("week") ? `${span(monday, addDays(monday, 6))}. ` : ""}${shifts ? `${count(shifts, "shift")}, ${howLong(total)} in all.` : "Nobody's on it yet. Give each person their usual week, and it fills itself from then on."}` : undefined}>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" aria-label="The week before" onClick={() => go(-1)}><ChevronLeft /></Button>
          {monday !== thisWeek && <Button variant="outline" onClick={() => go(0)}>This week</Button>}
          <Button variant="outline" size="icon" aria-label="The week after" onClick={() => go(1)}><ChevronRight /></Button>
        </div>
      </PageHead>

      {people.length === 0 ? (
        <Nothing className="mt-8" title="No one to put on it yet" text="Add your team first. Then give each person their usual hours, and the rota fills itself every week.">
          <Button asChild><Link href="/staff?new=1">Add someone</Link></Button>
        </Nothing>
      ) : (
        <div className={cn("transition-opacity", isPlaceholderData && "opacity-50")}>
          <WeekGrid className="mt-8 hidden lg:block" people={people} days={rota.days} today={today} planned={planned} siteName={siteName} onOpen={open} onWeek={setWeek} />
          <DayList className="mt-6 lg:hidden" people={people} days={rota.days} day={rota.days.includes(day) ? day : rota.days[0]} today={today} onDay={setDay} siteName={siteName} onOpen={open} onWeek={setWeek} />
        </div>
      )}

      {shift && (
        <ShiftSheet
          key={`${shift.person.id}-${shift.date}`}
          of={shift}
          onClose={() => setShift(null)}
          onHours={() => { setWeek(people.find((p) => p.id === shift.person.id) ?? null); setShift(null); }}
          onTimes={shift.cell?.evaluation?.clockInAt ? () => { setCard({ person: shift.person, from: shift.date, to: shift.date }); setShift(null); } : undefined}
        />
      )}
      {week && usual && <UsualHoursSheet person={week} usual={usual.contracts[week.id]} onClose={() => setWeek(null)} />}
      {card && <CardSheet of={card} onClose={() => setCard(null)} />}
    </>
  );
}

/** How it turned out, once it has. */
function outcome(cell: Cell | null | undefined, date: string, today: string): { text: string; tone: "bad" | "late" | "good" | "quiet" } | null {
  const e = cell?.evaluation;
  if (!e) return null;
  if (e.status === "no_show") return { text: date < today ? "Didn't come in" : "Not here", tone: "bad" };
  if (e.onBreakSince) return { text: `On a break since ${hhmm(e.onBreakSince)}`, tone: "quiet" };
  if (e.lateMinutes > 0) return { text: `${howLong(e.lateMinutes)} late`, tone: "late" };
  if (e.onShiftNow) return { text: `In since ${hhmm(e.clockInAt!)}`, tone: "good" };
  if (e.status === "unscheduled") return { text: `Worked ${howLong(e.workedMinutes)}`, tone: "quiet" };
  if (e.leftEarlyMinutes > 0) return { text: `Left ${howLong(e.leftEarlyMinutes)} early`, tone: "late" };
  return null;
}
const toneText = { bad: "text-destructive font-semibold", late: "text-warning font-semibold", good: "text-success font-semibold", quiet: "text-muted-foreground" };

interface ViewProps {
  people: RotaPerson[];
  days: string[];
  today: string;
  siteName: (id?: number | null) => string | undefined;
  onOpen: (p: RotaPerson, date: string) => void;
  onWeek: (p: RotaPerson) => void;
  className?: string;
}

/** The whole week on a computer: people down the side, days along the top, like the one pinned up in the kitchen. */
function WeekGrid({ people, days, today, planned, siteName, onOpen, onWeek, className }: ViewProps & { planned: (p: RotaPerson) => number }) {
  return (
    <div className={className}>
      <table className="w-full table-fixed border-collapse">
        <colgroup><col className="w-[196px]" />{days.map((d) => <col key={d} />)}<col className="w-[78px]" /></colgroup>
        <thead>
          <tr className="border-b-2 border-foreground">
            <th className="pb-2.5 text-left"><span className="sr-only">Person</span></th>
            {days.map((d) => (
              <th key={d} scope="col" className={cn("px-1.5 pb-2.5 text-left font-normal", d === today && "relative")}>
                <span className="font-brand text-[1.9rem] font-extrabold leading-none tabular-nums">{dayNumber(d)}</span>
                <span className={cn("ml-1.5 text-[15px]", d === today ? "font-bold text-fence" : "text-muted-foreground")}>{d === today ? "Today" : shortDay(d)}</span>
              </th>
            ))}
            <th scope="col" className="pb-2.5 text-right text-[15px] font-normal text-muted-foreground">Total</th>
          </tr>
        </thead>
        <tbody>
          {people.map((p) => (
            <tr key={p.id} className="border-b border-border">
              <th scope="row" className="py-2.5 pr-3 text-left align-top font-normal">
                <button type="button" onClick={() => onWeek(p)} className="flex w-full items-center gap-2.5 rounded-lg py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <Person name={fullName(p)} id={p.id} className="h-10 w-10" />
                  <span className="min-w-0">
                    <span className="block truncate text-base font-semibold leading-tight">{fullName(p)}</span>
                    <span className="block text-sm text-muted-foreground underline underline-offset-2">{p.hasContract ? "Usual week" : "Set usual week"}</span>
                  </span>
                </button>
              </th>
              {days.map((d) => {
                const cell = p.days[d];
                const s = onRota(cell);
                const o = outcome(cell, d, today);
                const cancelled = cell?.shift?.status === "cancelled";
                return (
                  <td key={d} className={cn("p-1 align-top", d === today && "bg-fence/[0.07]")}>
                    <button
                      type="button"
                      onClick={() => onOpen(p, d)}
                      aria-label={`${p.firstName}, ${fullDate(d)}: ${s ? `${s.startTime} to ${s.endTime}` : cancelled ? "cancelled" : "off"}`}
                      className="group flex min-h-[4.25rem] w-full flex-col items-start justify-center rounded-lg px-2 py-1.5 text-left hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {s ? (
                        <>
                          <span className={cn("whitespace-nowrap font-brand text-[1.28rem] font-bold leading-tight tabular-nums", d < today && "text-muted-foreground")}>{s.startTime}–{s.endTime}</span>
                          {siteName(s.locationId) && <span className="block w-full truncate text-[13px] leading-snug text-muted-foreground">{siteName(s.locationId)}</span>}
                          {s.notes && <span className="block w-full truncate text-[13px] leading-snug">{s.notes}</span>}
                        </>
                      ) : cancelled ? (
                        <span className="text-[13px] text-muted-foreground"><s className="font-brand text-lg">{cell.shift!.startTime}–{cell.shift!.endTime}</s><br />Cancelled</span>
                      ) : !o && (
                        <Plus aria-hidden className="mx-auto h-5 w-5 text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100" />
                      )}
                      {o && <span className={cn("block text-[13px] leading-snug", toneText[o.tone])}>{o.text}</span>}
                    </button>
                  </td>
                );
              })}
              <td className="py-3 pt-6 text-right align-top font-brand text-xl font-bold leading-none tabular-nums">{planned(p) ? howLong(planned(p)) : <span className="text-muted-foreground">0</span>}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className="pt-3 text-left text-[15px] font-normal text-muted-foreground">People on</th>
            {days.map((d) => <td key={d} className="px-3 pt-3 font-brand text-xl font-bold tabular-nums">{people.filter((p) => onRota(p.days[d])).length || <span className="text-muted-foreground">0</span>}</td>)}
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** One day at a time on a phone. */
function DayList({ people, days, day, today, onDay, siteName, onOpen, onWeek, className }: ViewProps & { day: string; onDay: (d: string) => void }) {
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => { strip.current?.querySelector<HTMLElement>("[aria-checked=true]")?.scrollIntoView({ block: "nearest", inline: "center" }); }, [day]);
  const on = people.filter((p) => onRota(p.days[day]) || p.days[day]?.evaluation).sort((a, b) => (onRota(a.days[day])?.startTime ?? "99").localeCompare(onRota(b.days[day])?.startTime ?? "99"));
  const off = people.filter((p) => !on.includes(p));

  return (
    <div className={className}>
      <div ref={strip} role="radiogroup" aria-label="Day" className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:-mx-6 sm:px-6">
        {days.map((d) => (
          <button key={d} type="button" role="radio" aria-checked={d === day} onClick={() => onDay(d)} className={cn("flex h-[4.5rem] min-w-[2.7rem] flex-1 flex-col items-center justify-center gap-1 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", d === day ? "bg-foreground text-background" : d === today ? "text-fence" : "text-muted-foreground")}>
            <span className="text-[13px] font-semibold leading-none">{shortDay(d)}</span>
            <span className="font-brand text-[1.7rem] font-extrabold leading-none tabular-nums">{dayNumber(d)}</span>
          </button>
        ))}
      </div>
      <h2 className="mt-6 font-brand text-[1.9rem] font-extrabold leading-none">{day === today ? "Today" : longDay(day)}, {on.some((p) => onRota(p.days[day])) ? count(on.filter((p) => onRota(p.days[day])).length, "person", "people") : "nobody"} on</h2>
      <ul className="mt-3 border-t-2 border-foreground">
        {on.map((p) => {
          const s = onRota(p.days[day]);
          const o = outcome(p.days[day], day, today);
          return (
            <li key={p.id} className="border-b border-border">
              <button type="button" onClick={() => onOpen(p, day)} className="flex w-full items-center gap-3.5 py-3.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <Person name={fullName(p)} id={p.id} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[17px] font-semibold leading-tight">{fullName(p)}</span>
                  <span className="block truncate text-[15px] text-muted-foreground">{[siteName(s?.locationId), s?.notes].filter(Boolean).join(", ") || (s ? howLong(shiftLength(s.startTime, s.endTime)) : "Not on the rota")}</span>
                </span>
                <span className="shrink-0 text-right">
                  {s && <span className="block font-brand text-2xl font-bold leading-none tabular-nums">{s.startTime}–{s.endTime}</span>}
                  {o && <span className={cn("mt-0.5 block text-sm", toneText[o.tone])}>{o.text}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {off.length > 0 && (
        <>
          <h3 className="mt-7 text-base font-semibold text-muted-foreground">Off</h3>
          <ul className="mt-1">
            {off.map((p) => (
              <li key={p.id} className="flex items-center gap-3 border-b border-border py-2.5 last:border-0">
                <Person name={fullName(p)} id={p.id} className="h-9 w-9 text-base" />
                <span className="min-w-0 flex-1 truncate text-base">{fullName(p)}{p.days[day]?.shift?.status === "cancelled" && <span className="text-muted-foreground">, shift cancelled</span>}</span>
                {p.hasContract ? <Button size="sm" variant="outline" className="h-10" onClick={() => onOpen(p, day)}>Add shift</Button> : <Button size="sm" variant="outline" className="h-10" onClick={() => onWeek(p)}>Usual week</Button>}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
