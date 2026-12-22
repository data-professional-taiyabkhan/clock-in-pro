import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { cleanError } from "@/lib/types";
import { count, dateKeyOf, fullDate, hhmm, howLong } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field, Pick } from "@/components/app/kit";
import { Trouble } from "@/components/app/street";
import { onRota, refreshRota, useSites, type Cell } from "./data";

export interface ShiftOf { person: { id: number; firstName: string; lastName: string }; date: string; cell: Cell | null }

/** Minutes between two times, over midnight if need be. */
export const shiftLength = (start: string, end: string) => {
  const m = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  return (m(end) - m(start) + 1440) % 1440 || 1440;
};

/** One person's shift on one day. */
export function ShiftSheet({ of, onClose, onHours, onTimes }: { of: ShiftOf; onClose: () => void; onHours?: () => void; onTimes?: () => void }) {
  const { person, date, cell } = of;
  const shift = cell?.shift ?? null;
  const planned = onRota(cell);
  const done = cell?.evaluation;
  const { data: sites } = useSites();
  const { toast } = useToast();
  const [start, setStart] = useState(shift?.startTime ?? "09:00");
  const [end, setEnd] = useState(shift?.endTime ?? "17:00");
  const [site, setSite] = useState(String(shift?.locationId ?? (sites?.length === 1 ? sites[0].id : "")));
  const [notes, setNotes] = useState(shift?.notes ?? "");

  const saved = (title: string) => { refreshRota(); toast({ title }); onClose(); };
  const save = useMutation({
    mutationFn: (status: "scheduled" | "cancelled") =>
      apiRequest("/api/schedules/shifts", { method: "POST", body: { userId: person.id, date, startTime: start, endTime: end, locationId: site ? Number(site) : null, notes: notes.trim() || null, status } }),
    onSuccess: (_r, status) => saved(status === "cancelled" ? `${person.firstName}'s shift is cancelled` : "Shift saved"),
  });
  const undo = useMutation({
    mutationFn: () => apiRequest(`/api/schedules/shifts/${shift!.shiftId}`, { method: "DELETE" }),
    onSuccess: () => saved("Back to how it was"),
  });
  const busy = save.isPending || undo.isPending;
  // Putting a day back to the usual hours only makes sense while it's still to come
  const oneOff = shift?.source === "shift" && date >= dateKeyOf(Date.now());
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate("scheduled"); };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{person.firstName}, {fullDate(date)}</DialogTitle>
          {done?.clockInAt ? (
            <DialogDescription>
              Clocked in at {hhmm(done.clockInAt)}{done.clockOutAt && !done.onShiftNow ? ` and out at ${hhmm(done.clockOutAt)}` : ""}, {howLong(done.workedMinutes)} {done.onShiftNow ? "so far" : "in all"}.
              {done.lateMinutes > 0 && ` ${count(done.lateMinutes, "minute")} late.`}
            </DialogDescription>
          ) : done?.status === "no_show" ? (
            <DialogDescription>Hasn't clocked in for this shift.</DialogDescription>
          ) : shift?.status === "cancelled" ? (
            <DialogDescription>This shift is cancelled. Save it to put it back.</DialogDescription>
          ) : null}
        </DialogHeader>

        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Starts">{(id) => <Input id={id} type="time" step={300} required value={start} onChange={(e) => setStart(e.target.value)} />}</Field>
            <Field label="Finishes">{(id) => <Input id={id} type="time" step={300} required value={end} onChange={(e) => setEnd(e.target.value)} />}</Field>
          </div>
          {start && end && <p className="text-[15px] text-muted-foreground">{howLong(shiftLength(start, end))}{end <= start && ", finishing the next morning"}</p>}
          {!!sites?.length && (
            <Field label="Where">{(id) => (
              <Pick id={id} value={site} onChange={(e) => setSite(e.target.value)}>
                <option value="">Any of their sites</option>
                {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Pick>
            )}</Field>
          )}
          <Field label="Note for them" hint="They see it next to the shift.">{(id) => <Input id={id} maxLength={240} value={notes} onChange={(e) => setNotes(e.target.value)} />}</Field>
          <Trouble>{(save.isError && cleanError(save.error)) || (undo.isError && cleanError(undo.error))}</Trouble>
          <Button type="submit" className="h-12 w-full" disabled={busy}>{planned ? "Save changes" : shift ? "Put it back" : "Add shift"}</Button>
          <div className="flex flex-wrap gap-2.5 [&>*]:flex-1">
            {planned && <Button type="button" variant="outline" className="h-12 text-destructive" disabled={busy} onClick={() => save.mutate("cancelled")}>Cancel this shift</Button>}
            {oneOff && <Button type="button" variant="outline" className="h-12" disabled={busy} onClick={() => undo.mutate()}>Undo my change</Button>}
          </div>
        </form>

        {(onHours || onTimes) && (
          <div className="flex flex-wrap gap-x-6 gap-y-2 border-t border-border pt-4 text-[15px]">
            {onTimes && <button type="button" className="font-semibold underline decoration-2 underline-offset-4" onClick={onTimes}>Clock-ins on this day</button>}
            {onHours && <button type="button" className="font-semibold underline decoration-2 underline-offset-4" onClick={onHours}>{person.firstName}'s usual hours</button>}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
