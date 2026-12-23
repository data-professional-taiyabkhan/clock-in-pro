import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { cleanError } from "@/lib/types";
import { useOrg } from "@/lib/session";
import { dateKeyOf, hhmm, howLong } from "@/lib/format";
import { needsCheck, plainNote } from "@shared/attendance";
import { useToast } from "@/hooks/use-toast";
import type { ClockIn } from "@/lib/attendance";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/app/kit";
import { Trouble } from "@/components/app/street";
import { refreshHours } from "./data";
import { shiftLength } from "./shift-sheet";

export interface TimesOf { person: { id: number; firstName: string }; record?: ClockIn; date?: string; start?: string; end?: string }

interface BreakRow { start: string; end: string; paid: boolean }

/** Put a wrong time right, or add one that was missed. The time card keeps a note of what it said before. */
export function TimesSheet({ of, onClose }: { of: TimesOf; onClose: () => void }) {
  const { person, record } = of;
  const { toast } = useToast();
  const today = dateKeyOf(Date.now());
  const [date, setDate] = useState(record?.date ?? of.date ?? today);
  const [start, setStart] = useState(record ? hhmm(record.clockInTime) : of.start ?? "");
  const [end, setEnd] = useState(record?.clockOutTime ? hhmm(record.clockOutTime) : of.end ?? "");
  const [breaks, setBreaks] = useState<BreakRow[]>(() => (record?.breaks ?? []).map((b) => ({ start: hhmm(b.from), end: b.to ? hhmm(b.to) : "", paid: b.paid })));
  const { data: org } = useOrg();
  const paid = org?.breakRule === "paid";
  const change = (at: number, more: Partial<BreakRow>) => setBreaks((all) => all.map((b, i) => (i === at ? { ...b, ...more } : b)));
  const [note, setNote] = useState("");
  const [deleting, setDeleting] = useState(false);
  const saved = (title: string) => { refreshHours(); toast({ title }); onClose(); };

  const save = useMutation({
    mutationFn: () => {
      const body = { date, start, end: end || null, note: note.trim() || undefined, breaks: breaks.map((b) => ({ ...b, end: b.end || null })) };
      return record ? apiRequest(`/api/attendance/${record.id}`, { method: "PATCH", body }) : apiRequest("/api/attendance", { method: "POST", body: { ...body, userId: person.id } });
    },
    onSuccess: () => saved(record ? "Times changed" : "Added to their time card"),
  });
  const ok = useMutation({ mutationFn: () => apiRequest(`/api/attendance/${record!.id}/ok`, { method: "POST" }), onSuccess: () => saved("Marked as right") });
  const remove = useMutation({
    mutationFn: () => apiRequest(`/api/attendance/${record!.id}`, { method: "DELETE" }),
    onSuccess: () => saved("Deleted"),
    onError: (e) => { setDeleting(false); toast({ title: "That didn't work", description: cleanError(e), variant: "destructive" }); },
  });
  const flagged = needsCheck(record?.notes);
  const off = breaks.reduce((sum, b) => sum + (!b.paid && b.start && b.end ? shiftLength(b.start, b.end) : 0), 0);
  const busy = save.isPending || ok.isPending || remove.isPending;
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(); };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{record ? `Change ${person.firstName}'s times` : `Add a clock-in for ${person.firstName}`}</DialogTitle>
          <DialogDescription>{record?.notes ? plainNote(record.notes) : record ? "The card keeps a note of what it said before, and who changed it." : "For a shift they worked but didn't clock in for."}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Day">{(id) => <Input id={id} type="date" required max={today} value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Started">{(id) => <Input id={id} type="time" required value={start} onChange={(e) => setStart(e.target.value)} />}</Field>
            <Field label="Finished" hint={date === today || (record && !record.clockOutTime) ? "Leave empty if they're still at work." : undefined}>{(id) => <Input id={id} type="time" value={end} onChange={(e) => setEnd(e.target.value)} />}</Field>
          </div>
          {(breaks.length > 0 || org?.breakRule !== "off") && (
            <fieldset>
              <legend className="text-[15px] font-semibold">Breaks</legend>
              {breaks.map((b, i) => (
                <div key={i} className="mt-2 grid grid-cols-[1fr_auto_1fr_auto] items-center gap-2">
                  <Input type="time" required aria-label="Break started" value={b.start} onChange={(e) => change(i, { start: e.target.value })} />
                  <span className="text-[15px] text-muted-foreground">to</span>
                  <Input type="time" required={!!end} aria-label="Break finished" value={b.end} onChange={(e) => change(i, { end: e.target.value })} />
                  <Button type="button" variant="ghost" size="icon" aria-label="Take this break off" onClick={() => setBreaks((all) => all.filter((_, n) => n !== i))}><X /></Button>
                </div>
              ))}
              <Button type="button" variant="outline" size="sm" className="mt-2 h-10" onClick={() => setBreaks((all) => [...all, { start: "", end: "", paid }])}><Plus />Add a break</Button>
            </fieldset>
          )}
          {start && end && <p className="text-[15px] text-muted-foreground">{howLong(Math.max(0, shiftLength(start, end) - off))}{off > 0 && ` after ${howLong(off)} of unpaid break`}{end <= start && ", finishing the next morning"}</p>}
          <Field label="Why, if it helps">{(id) => <Input id={id} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
          <Trouble>{(save.isError && cleanError(save.error)) || (ok.isError && cleanError(ok.error))}</Trouble>
          <Button type="submit" className="h-12 w-full" disabled={busy}>{record ? "Save the new times" : "Add it"}</Button>
          {record && (
            <div className="flex flex-wrap gap-2.5 [&>*]:flex-1">
              {flagged && <Button type="button" variant="outline" className="h-12" disabled={busy} onClick={() => ok.mutate()}>It's right as it is</Button>}
              <Button type="button" variant="outline" className="h-12 text-destructive" disabled={busy} onClick={() => setDeleting(true)}>Delete it</Button>
            </div>
          )}
        </form>
        <ConfirmDialog open={deleting} onOpenChange={setDeleting} title="Delete this clock-in?" description={`It comes off ${person.firstName}'s hours for good.`} confirmLabel="Delete it" cancelLabel="Keep it" destructive pending={remove.isPending} onConfirm={() => remove.mutate()} />
      </DialogContent>
    </Dialog>
  );
}
