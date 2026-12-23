import type { ReactNode } from "react";
import { Pencil } from "lucide-react";
import { breakMinutes, needsCheck, plainNote } from "@shared/attendance";
import { minutesOf, totalMinutes, type ClockIn } from "@/lib/attendance";
import { dayNumber, hhmm, howLong, payHours, shortDay } from "@/lib/format";
import { cn } from "@/lib/utils";

const INK = "#262257";
const STAMP = "#B5380B";

interface TimeCardProps {
  name: string;
  period: ReactNode;
  records: ClockIn[];
  /** Every day of the period, to show the days off as well. Leave out for long periods. */
  days?: string[];
  onEdit?: (record: ClockIn) => void;
  className?: string;
}

/** A paper time card, the way clocking in used to look, filled in by the app. */
export function TimeCard({ name, period, records, days, onEdit, className }: TimeCardProps) {
  const byDay = new Map<string, ClockIn[]>();
  for (const r of [...records].sort((a, b) => a.clockInTime.localeCompare(b.clockInTime))) byDay.set(r.date, [...(byDay.get(r.date) ?? []), r]);
  const rows = days ?? Array.from(byDay.keys()).sort();
  const total = totalMinutes(records);

  return (
    <div className={cn("relative rounded-md bg-paper px-4 pb-4 pt-5 shadow-[0_26px_50px_-30px_rgba(20,20,60,0.65)] sm:px-6", className)} style={{ color: INK }}>
      <div className="flex items-end justify-between gap-3 border-b-2 pb-2.5" style={{ borderColor: INK }}>
        <p className="min-w-0 one-line font-brand text-[1.9rem] font-extrabold leading-none">{name}</p>
        <p className="shrink-0 text-right text-sm font-medium leading-tight">{period}</p>
      </div>

      {rows.length === 0 && <p className="py-8 text-[15px]">Nothing clocked in this period.</p>}
      <ul>
        {rows.map((date) => {
          const shifts = byDay.get(date) ?? [];
          return (
            <li key={date} className="grid grid-cols-[3.4rem_minmax(0,1fr)] gap-3 border-b border-dashed py-2.5 last:border-0" style={{ borderColor: "rgba(38,34,87,0.28)" }}>
              <span className="pt-1 text-[15px] font-semibold leading-none">
                {shortDay(date)} <span className="font-normal opacity-75">{dayNumber(date)}</span>
              </span>
              <div className="min-w-0 space-y-2">
                {shifts.length === 0 && <span className="block pt-0.5 text-[15px] opacity-55">Off</span>}
                {shifts.map((r, i) => <Entry key={r.id} record={r} first={i === 0} onEdit={onEdit} />)}
              </div>
            </li>
          );
        })}
      </ul>

      <div className="mt-1 flex items-baseline justify-between border-t-2 pt-2.5" style={{ borderColor: INK }}>
        <span className="text-[15px] font-semibold">Total</span>
        <span>
          <span className="font-brand text-3xl font-extrabold leading-none">{howLong(total)}</span>
          <span className="ml-2.5 text-sm opacity-75">{payHours(total)} hours</span>
        </span>
      </div>
    </div>
  );
}

function Entry({ record: r, first, onEdit }: { record: ClockIn; first: boolean; onEdit?: (r: ClockIn) => void }) {
  const late = first && r.schedule?.status === "late" ? r.schedule.lateMinutes : 0;
  const early = r.clockOutTime ? r.schedule?.leftEarlyMinutes ?? 0 : 0;
  const note = plainNote(r.notes);
  const flag = needsCheck(r.notes);
  return (
    <div>
      <div className="flex items-center gap-x-3">
        <span className="whitespace-nowrap font-brand text-[1.45rem] font-bold leading-none" style={{ color: "#3B34B0" }}>
          {hhmm(r.clockInTime)} <span className="px-0.5 text-base font-semibold" style={{ color: INK }}>to</span> {r.clockOutTime ? hhmm(r.clockOutTime) : <span style={{ color: "#0B7A55" }}>now</span>}
        </span>
        <span className="ml-auto whitespace-nowrap font-brand text-xl font-bold leading-none">{howLong(minutesOf(r))}</span>
        {onEdit && (
          <button type="button" onClick={() => onEdit(r)} aria-label={`Change ${hhmm(r.clockInTime)}`} className="-my-2 -mr-2 grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-[#262257]/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#3B34B0]">
            <Pencil className="h-4 w-4" />
          </button>
        )}
      </div>
      {r.breaks.map((b) => (
        <p key={b.from} className="mt-1 text-sm">
          {b.to ? `Break ${hhmm(b.from)} to ${hhmm(b.to)}, ${howLong(breakMinutes(b, r))}` : `On a break since ${hhmm(b.from)}`}{b.paid && " (paid)"}
        </p>
      ))}
      {(late > 0 || early > 0) && (
        <p className="mt-1.5 flex flex-wrap gap-2">
          {late > 0 && <Stamp>{late === 1 ? "1 minute" : howLong(late)} late</Stamp>}
          {early > 0 && <Stamp>Left {howLong(early)} early</Stamp>}
        </p>
      )}
      {note && <p className={cn("mt-1 text-sm leading-snug", flag ? "font-semibold" : "opacity-75")} style={flag ? { color: STAMP } : undefined}>{note}</p>}
    </div>
  );
}

const Stamp = ({ children }: { children: ReactNode }) => (
  <span className="-rotate-1 rounded border-2 px-1.5 font-brand text-base font-extrabold leading-snug" style={{ color: STAMP, borderColor: STAMP }}>{children}</span>
);
