import { useMemo, useState } from "react";
import { Link } from "wouter";
import { ChevronDown, Download } from "lucide-react";
import { needsCheck, plainNote } from "@shared/attendance";
import { minutesOf, totalMinutes, unpaidMinutes, type ClockIn } from "@/lib/attendance";
import { addDays, daysBetween, endOfMonth, startOfMonth, startOfWeek } from "@/lib/dates";
import { count, dateKeyOf, dayNumber, hhmm, howLong, longDay, payHours, shortDay, span } from "@/lib/format";
import { fullName, type SafeUser } from "@/lib/types";
import { downloadCsv } from "@/lib/csv";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Choices, Field, Nothing, PageHead, Person } from "@/components/app/kit";
import { cn } from "@/lib/utils";
import { CardSheet, type CardOf } from "./card-sheet";
import { useHours, useSites, useStaff } from "./data";

type Period = "week" | "last-week" | "month" | "last-month" | "dates";

interface Row { person: SafeUser; records: ClockIn[]; minutes: number; days: number; late: number; checks: number; byDay: Map<string, ClockIn[]> }

export function HoursPage() {
  const today = dateKeyOf(Date.now());
  const monday = startOfWeek(today);
  const lastMonth = startOfMonth(addDays(startOfMonth(today), -1));
  const [period, setPeriod] = useState<Period>("week");
  const [own, setOwn] = useState({ from: startOfMonth(today), to: today });
  const [from, to] = {
    week: [monday, addDays(monday, 6)],
    "last-week": [addDays(monday, -7), addDays(monday, -1)],
    month: [startOfMonth(today), endOfMonth(today)],
    "last-month": [lastMonth, endOfMonth(lastMonth)],
    dates: own.from && own.to && own.from <= own.to ? [own.from, own.to] : [today, today],
  }[period];
  const { data: records, isPlaceholderData, error } = useHours(from, to);
  const { data: staff } = useStaff();
  const { data: sites } = useSites();
  const [card, setCard] = useState<CardOf | null>(null);

  const rows = useMemo<Row[]>(() => {
    if (!records || !staff) return [];
    const mine = new Map<number, ClockIn[]>();
    for (const r of records) mine.set(r.userId, [...(mine.get(r.userId) ?? []), r]);
    return staff
      .filter((u) => mine.has(u.id) || (u.isActive && u.role === "employee"))
      .map((person) => {
        const list = mine.get(person.id) ?? [];
        const byDay = new Map<string, ClockIn[]>();
        for (const r of list) byDay.set(r.date, [...(byDay.get(r.date) ?? []), r]);
        return { person, records: list, byDay, minutes: totalMinutes(list), days: byDay.size, late: Array.from(byDay.values()).filter((d) => d[0].schedule?.status === "late").length, checks: list.filter((r) => needsCheck(r.notes)).length };
      })
      .sort((a, b) => fullName(a.person).localeCompare(fullName(b.person)));
  }, [records, staff]);

  const days = daysBetween(from, to);
  const weekly = days.length <= 7;
  const total = rows.reduce((sum, r) => sum + r.minutes, 0);
  const checks = rows.reduce((sum, r) => sum + r.checks, 0);
  const stillIn = (records ?? []).filter((r) => !r.clockOutTime).length;

  const file = (what: string) => `${what}_${from}_to_${to}.csv`;
  const totals = () =>
    downloadCsv(file("hours"), [
      ["First name", "Last name", "Email", "From", "To", "Days worked", "Hours", "Hours and minutes", "Unpaid breaks", "Times late"],
      ...rows.filter((r) => r.records.length).map((r) => [r.person.firstName, r.person.lastName, r.person.email, from, to, r.days, payHours(r.minutes), howLong(r.minutes), payHours(r.records.reduce((sum, c) => sum + unpaidMinutes(c), 0)), r.late]),
    ]);
  const every = () =>
    downloadCsv(file("clock-ins"), [
      ["First name", "Last name", "Email", "Date", "Day", "Shift start", "Shift finish", "Clocked in", "Clocked out", "Breaks", "Unpaid break minutes", "Hours", "Minutes late", "Minutes left early", "Site", "How", "Note"],
      ...rows.flatMap((r) =>
        r.records.map((c, i, all) => {
          const first = all.findIndex((x) => x.date === c.date) === i;
          return [
            r.person.firstName, r.person.lastName, r.person.email, c.date, longDay(c.date),
            c.schedule?.scheduledStart ? hhmm(c.schedule.scheduledStart) : "", c.schedule?.scheduledEnd ? hhmm(c.schedule.scheduledEnd) : "",
            hhmm(c.clockInTime), c.clockOutTime ? hhmm(c.clockOutTime) : "",
            c.breaks.map((b) => `${hhmm(b.from)} to ${b.to ? hhmm(b.to) : "now"}${b.paid ? " (paid)" : ""}`).join(", "), unpaidMinutes(c), c.clockOutTime ? payHours(minutesOf(c)) : "",
            first ? c.schedule?.lateMinutes || 0 : 0, c.clockOutTime ? c.schedule?.leftEarlyMinutes || 0 : 0,
            sites?.find((s) => s.id === c.locationId)?.name ?? "", { face: "Face", pin: "PIN", manual: "Added by a manager" }[c.checkInMethod ?? ""] ?? "", plainNote(c.notes),
          ];
        }),
      ),
    ]);

  return (
    <>
      <PageHead
        title={records ? `${howLong(total)} worked` : "Hours"}
        text={records ? [span(from, to), stillIn ? `${count(stillIn, "person is", "people are")} still in, counted up to now` : "", checks ? `${count(checks, "clock-in")} worth a look before you pay anyone` : ""].filter(Boolean).join(". ") + "." : undefined}
      >
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button className="h-12" disabled={!records?.length}><Download />Download <ChevronDown /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-72 rounded-2xl p-2">
            <DropdownMenuItem onSelect={totals} className="flex-col items-start gap-0.5 rounded-xl px-3 py-2.5 text-base">
              <span className="font-semibold">Totals for payroll</span><span className="text-sm text-muted-foreground">One line for each person, unpaid breaks taken off</span>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={every} className="flex-col items-start gap-0.5 rounded-xl px-3 py-2.5 text-base">
              <span className="font-semibold">Every clock-in</span><span className="text-sm text-muted-foreground">Times, breaks, lateness, site and notes</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </PageHead>

      <Choices<Period>
        label="Period"
        className="mt-6"
        value={period}
        onChange={setPeriod}
        options={[{ value: "week", label: "This week" }, { value: "last-week", label: "Last week" }, { value: "month", label: "This month" }, { value: "last-month", label: "Last month" }, { value: "dates", label: "Choose dates" }]}
      />
      {period === "dates" && (
        <div className="mt-4 grid max-w-md grid-cols-2 gap-3">
          <Field label="From">{(id) => <Input id={id} type="date" max={own.to || today} value={own.from} onChange={(e) => setOwn((o) => ({ ...o, from: e.target.value }))} />}</Field>
          <Field label="To">{(id) => <Input id={id} type="date" min={own.from} max={today} value={own.to} onChange={(e) => setOwn((o) => ({ ...o, to: e.target.value }))} />}</Field>
        </div>
      )}

      {error ? (
        <Nothing className="mt-8" title="Try a shorter period" text="You can look at up to a year at a time." />
      ) : !records || !staff ? (
        <Skeleton className="mt-7 h-96 w-full" />
      ) : rows.length === 0 ? (
        <Nothing className="mt-8" title="No hours yet" text="They fill in by themselves as your team clocks in and out."><Button asChild><Link href="/staff?new=1">Add someone</Link></Button></Nothing>
      ) : (
        <div className={cn("mt-6 transition-opacity", isPlaceholderData && "opacity-50")}>
          <table className="w-full table-fixed border-collapse">
            <colgroup><col />{weekly && days.map((d) => <col key={d} className="hidden w-[9.4%] lg:table-column" />)}{!weekly && <col className="hidden w-[16%] sm:table-column" />}{!weekly && <col className="hidden w-[16%] sm:table-column" />}<col className="w-[118px]" /></colgroup>
            <thead>
              <tr className="border-b-2 border-foreground text-left text-[15px] text-muted-foreground">
                <th className="pb-2.5 font-normal"><span className="sr-only">Person</span></th>
                {weekly && days.map((d) => (
                  <th key={d} scope="col" className="hidden pb-2.5 font-normal lg:table-cell">
                    <span className={cn("font-brand text-[1.7rem] font-extrabold leading-none tabular-nums", d <= today ? "text-foreground" : "text-muted-foreground")}>{dayNumber(d)}</span> <span className={cn(d === today && "font-bold text-fence")}>{d === today ? "Today" : shortDay(d)}</span>
                  </th>
                ))}
                {!weekly && <th scope="col" className="hidden pb-2.5 font-normal sm:table-cell">Days worked</th>}
                {!weekly && <th scope="col" className="hidden pb-2.5 font-normal sm:table-cell">Times late</th>}
                <th scope="col" className="pb-2.5 text-right font-normal">Total</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.person.id} className="cursor-pointer border-b border-border hover:bg-accent/50" onClick={() => setCard({ person: r.person, from, to })}>
                  <th scope="row" className="py-3 pr-3 text-left font-normal">
                    <button type="button" className="flex w-full items-center gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      <Person name={fullName(r.person)} id={r.person.id} className="h-10 w-10" />
                      <span className="min-w-0">
                        <span className="block truncate text-[17px] font-semibold leading-tight">{fullName(r.person)}</span>
                        <span className="block text-sm">
                          {r.checks > 0 ? <span className="font-semibold text-destructive">{r.checks} to check</span>
                            : !r.person.isActive ? <span className="text-muted-foreground">Left</span>
                            : <span className={cn("text-muted-foreground", weekly ? "lg:hidden" : "sm:hidden")}>{r.days ? `${count(r.days, "day")}${r.late ? `, late ${r.late === 1 ? "once" : `${r.late} times`}` : ""}` : "Nothing yet"}</span>}
                        </span>
                      </span>
                    </button>
                  </th>
                  {weekly && days.map((d) => <DayCell key={d} records={r.byDay.get(d)} />)}
                  {!weekly && <td className="hidden font-brand text-2xl font-bold tabular-nums sm:table-cell">{r.days || <span className="text-muted-foreground">0</span>}</td>}
                  {!weekly && <td className={cn("hidden font-brand text-2xl font-bold tabular-nums sm:table-cell", r.late > 0 && "text-warning")}>{r.late || <span className="text-muted-foreground">0</span>}</td>}
                  <td className="text-right">
                    <span className="block whitespace-nowrap font-brand text-2xl font-extrabold leading-none tabular-nums">{r.minutes ? howLong(r.minutes) : <span className="text-muted-foreground">0</span>}</span>
                    {r.minutes > 0 && <span className="text-sm text-muted-foreground">{payHours(r.minutes)} hours</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-4 text-[15px] text-muted-foreground">Open someone's card to see each clock-in, change a time or add one that was missed.</p>
        </div>
      )}
      {card && <CardSheet of={card} onClose={() => setCard(null)} />}
    </>
  );
}

function DayCell({ records }: { records?: ClockIn[] }) {
  if (!records?.length) return <td aria-label="Off" className="hidden lg:table-cell" />;
  const late = records[0].schedule?.status === "late" ? records[0].schedule.lateMinutes : 0;
  const check = records.some((r) => needsCheck(r.notes));
  const open = records.some((r) => !r.clockOutTime);
  return (
    <td className="hidden align-middle lg:table-cell">
      <span className="block whitespace-nowrap font-brand text-xl font-bold leading-none tabular-nums">{howLong(totalMinutes(records))}</span>
      {check ? <span className="text-[13px] font-semibold text-destructive">Check</span> : late ? <span className="text-[13px] font-semibold text-warning">{howLong(late)} late</span> : open ? <span className="text-[13px] font-semibold text-success">Still in</span> : null}
    </td>
  );
}
