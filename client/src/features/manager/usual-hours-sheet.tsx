import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { cleanError } from "@/lib/types";
import { WEEKDAY_LONG, WEEK_ORDER } from "@/lib/dates";
import { howLong } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field, Pick } from "@/components/app/kit";
import { Trouble } from "@/components/app/street";
import { cn } from "@/lib/utils";
import { refreshRota, useSites, type UsualHours } from "./data";
import { shiftLength } from "./shift-sheet";

interface Day { on: boolean; start: string; end: string; site: string }

/** The week someone normally works. Set it once and the rota fills itself. */
export function UsualHoursSheet({ person, usual, onClose }: { person: { id: number; firstName: string }; usual?: UsualHours; onClose: () => void }) {
  const { data: sites } = useSites();
  const { toast } = useToast();
  const [days, setDays] = useState<Record<number, Day>>(() =>
    Object.fromEntries(WEEK_ORDER.map((d) => {
      const u = usual?.days.find((x) => x.dayOfWeek === d);
      return [d, { on: !!u, start: u?.startTime ?? "", end: u?.endTime ?? "", site: String(u?.locationId ?? "") }];
    })),
  );
  const [from, setFrom] = useState(usual?.effectiveFrom ?? "");
  const [to, setTo] = useState(usual?.effectiveTo ?? "");

  /** A day that's switched on starts out the same as the one before it. */
  const template = (skip?: number) => WEEK_ORDER.filter((d) => d !== skip && days[d].on && days[d].start).map((d) => days[d]).pop() ?? { on: true, start: "09:00", end: "17:00", site: sites?.length === 1 ? String(sites[0].id) : "" };
  const change = (d: number, more: Partial<Day>) => setDays((all) => ({ ...all, [d]: { ...all[d], ...more } }));
  const toggle = (d: number, on: boolean) => { const t = template(d); change(d, on ? { on, start: days[d].start || t.start, end: days[d].end || t.end, site: days[d].site || t.site } : { on }); };
  const weekdays = () => {
    const first = WEEK_ORDER.find((d) => days[d].on && days[d].start);
    const t = first === undefined ? template() : days[first];
    setDays((all) => ({ ...all, ...Object.fromEntries([1, 2, 3, 4, 5].map((d) => [d, { ...t, on: true }])) }));
  };

  const on = WEEK_ORDER.filter((d) => days[d].on);
  const total = on.reduce((sum, d) => sum + (days[d].start && days[d].end ? shiftLength(days[d].start, days[d].end) : 0), 0);
  const save = useMutation({
    mutationFn: () =>
      on.length === 0
        ? apiRequest(`/api/schedules/contracts/${person.id}`, { method: "DELETE" })
        : apiRequest(`/api/schedules/contracts/${person.id}`, {
            method: "PUT",
            body: { days: on.map((d) => ({ dayOfWeek: d, startTime: days[d].start, endTime: days[d].end, locationId: days[d].site ? Number(days[d].site) : null })), effectiveFrom: from || null, effectiveTo: to || null },
          }),
    onSuccess: () => { refreshRota(); toast({ title: on.length ? `${person.firstName}'s week is on the rota` : `${person.firstName} has no usual hours now` }); onClose(); },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(); };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{person.firstName}'s usual week</DialogTitle>
          <DialogDescription>These hours go on the rota every week from now on. Past shifts stay as they were.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-5">
          <div>
            <Button type="button" variant="outline" size="sm" className="h-10" onClick={weekdays}>Same for Monday to Friday</Button>
            <ul className="mt-3 border-t border-border">
              {WEEK_ORDER.map((d) => {
                const day = days[d];
                return (
                  <li key={d} className="grid min-h-[4rem] grid-cols-1 items-center gap-x-4 gap-y-2 border-b border-border py-2.5 sm:grid-cols-[8.5rem_1fr]">
                    <label className="flex cursor-pointer items-center gap-3 text-base font-semibold">
                      <Checkbox checked={day.on} onCheckedChange={(v) => toggle(d, v === true)} />
                      {WEEKDAY_LONG[d]}
                      {!day.on && <span className="font-normal text-muted-foreground sm:hidden">off</span>}
                    </label>
                    {day.on ? (
                      <div className={cn("grid gap-2 pl-9 sm:pl-0", sites && sites.length > 1 ? "grid-cols-2 sm:grid-cols-[1fr_1fr_1.25fr]" : "grid-cols-2")}>
                        <Input type="time" step={300} required aria-label={`${WEEKDAY_LONG[d]} start`} value={day.start} onChange={(e) => change(d, { start: e.target.value })} />
                        <Input type="time" step={300} required aria-label={`${WEEKDAY_LONG[d]} finish`} value={day.end} onChange={(e) => change(d, { end: e.target.value })} />
                        {sites && sites.length > 1 && (
                          <Pick className="col-span-2 sm:col-span-1" aria-label={`${WEEKDAY_LONG[d]} site`} value={day.site} onChange={(e) => change(d, { site: e.target.value })}>
                            <option value="">Any site</option>
                            {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                          </Pick>
                        )}
                      </div>
                    ) : (
                      <span className="hidden text-muted-foreground sm:block">Off</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>

          <details open={!!(from || to)} className="group">
            <summary className="cursor-pointer text-[15px] font-semibold underline decoration-2 underline-offset-4">Only between certain dates</summary>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <Field label="From">{(id) => <Input id={id} type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />}</Field>
              <Field label="Until">{(id) => <Input id={id} type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />}</Field>
            </div>
          </details>

          <Trouble>{save.isError && cleanError(save.error)}</Trouble>
          <div className="flex items-center justify-between gap-4">
            <p className="text-base text-muted-foreground"><b className="font-brand text-2xl font-extrabold text-foreground">{howLong(total)}</b> a week</p>
            <Button type="submit" className="h-12 px-7" disabled={save.isPending || (on.length === 0 && !usual?.days.length)}>{on.length ? "Save the week" : "Remove their hours"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
