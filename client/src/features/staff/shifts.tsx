import { Nothing, PageHead, SectionTitle } from "@/components/app/kit";
import { Skeleton } from "@/components/ui/skeleton";
import { addDays, startOfWeek } from "@/lib/dates";
import { count, dayNumber, hhmm, howLong, longDay, span } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useMyShifts, useMySites, working, type ShiftDay } from "./data";

const NAMES = ["This week", "Next week"];

export function ShiftsTab() {
  const { data } = useMyShifts();
  const { data: sites } = useMySites();
  if (!data) return <Skeleton className="h-96 w-full" />;

  const ahead = data.days.filter((d) => working(d) && d.date >= data.today);
  const from = startOfWeek(data.today);
  const weeks = [0, 1, 2, 3].map((n) => {
    const start = addDays(from, n * 7);
    return { start, end: addDays(start, 6), days: data.days.filter((d) => d.date >= start && d.date <= addDays(start, 6)) };
  });
  const minutes = (days: ShiftDay[]) => days.reduce((sum, d) => { const s = working(d); return s ? sum + (new Date(s.endsAt).getTime() - new Date(s.startsAt).getTime()) / 60_000 : sum; }, 0);

  return (
    <>
      <PageHead title={ahead.length === 0 ? "No shifts yet" : `${count(ahead.length, "shift")} coming up`} />
      {ahead.length === 0 && <Nothing className="mt-7" title="Nothing on the rota" text="When your manager puts you down for a shift in the next four weeks, it shows up here." />}
      <div className="mt-8 space-y-10">
        {weeks.filter((w, i) => i === 0 ? ahead.length > 0 || w.days.some(working) : w.days.some(working)).map((w) => {
          const name = NAMES[Math.round((Date.parse(w.start) - Date.parse(from)) / 604_800_000)];
          return (
            <section key={w.start}>
              <div className="flex items-baseline justify-between gap-4">
                <SectionTitle>{name ?? span(w.start, w.end)}</SectionTitle>
                <p className="shrink-0 text-[15px] text-muted-foreground">{howLong(minutes(w.days))}</p>
              </div>
              <ul className="mt-3 border-t-2 border-foreground">
                {w.days.map((d) => <Day key={d.date} day={d} today={data.today} site={sites?.find((s) => s.id === d.shift?.locationId)?.name} />)}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}

function Day({ day, today, site }: { day: ShiftDay; today: string; site?: string }) {
  const s = working(day);
  const past = day.date < today;
  const isToday = day.date === today;
  const e = day.evaluation;
  return (
    <li className={cn("grid grid-cols-[6.75rem_minmax(0,1fr)] items-baseline gap-3 border-b border-border py-3.5", past && "text-muted-foreground")}>
      <span className="flex items-baseline gap-2">
        <span className="font-brand text-3xl font-extrabold leading-none tabular-nums">{dayNumber(day.date)}</span>
        <span className={cn("text-[15px]", isToday && "font-bold text-fence")}>{isToday ? "Today" : longDay(day.date).slice(0, 3)}</span>
      </span>
      <span className="min-w-0">
        {s ? (
          <>
            <span className="font-brand text-2xl font-bold leading-none">{s.startTime} to {s.endTime}</span>
            {site && <span className="mt-1 block text-[15px] text-muted-foreground">{site}</span>}
            {s.notes && <span className="mt-1 block text-[15px]">{s.notes}</span>}
            {past && e && <span className="mt-1 block text-[15px]">{e.clockInAt ? `You worked ${howLong(e.workedMinutes)}, in at ${hhmm(e.clockInAt)}` : "You didn't clock in"}</span>}
          </>
        ) : day.shift?.status === "cancelled" ? (
          <span className="text-base text-muted-foreground"><s>{day.shift.startTime} to {day.shift.endTime}</s> Cancelled</span>
        ) : (
          <span className="text-base text-muted-foreground">{past && e?.workedMinutes ? `You worked ${howLong(e.workedMinutes)}` : "Off"}</span>
        )}
      </span>
    </li>
  );
}
