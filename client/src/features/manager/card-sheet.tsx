import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { TimeCard } from "@/components/app/time-card";
import { daysBetween } from "@/lib/dates";
import { dateKeyOf, span } from "@/lib/format";
import { fullName } from "@/lib/types";
import { useHours } from "./data";
import { TimesSheet, type TimesOf } from "./times-sheet";

export interface CardOf { person: { id: number; firstName: string; lastName: string }; from: string; to: string }

/** Someone's time card, with a pencil next to every entry. */
export function CardSheet({ of, onClose }: { of: CardOf; onClose: () => void }) {
  const { person, from, to } = of;
  const { data } = useHours(from, to);
  const [times, setTimes] = useState<TimesOf | null>(null);
  const today = dateKeyOf(Date.now());
  const days = daysBetween(from, to);
  const mine = data?.filter((r) => r.userId === person.id);

  return (
    <>
      <Dialog open={!times} onOpenChange={(o) => !o && !times && onClose()}>
        <DialogContent className="bg-background sm:max-w-xl">
          <DialogTitle className="sr-only">{fullName(person)}'s time card</DialogTitle>
          <DialogDescription className="sr-only">{span(from, to)}</DialogDescription>
          <div className="pt-9 sm:pt-6">
            {mine ? (
              <TimeCard name={fullName(person)} period={span(from, to)} records={mine} days={days.length <= 7 ? days.filter((d) => d <= today) : undefined} onEdit={(record) => setTimes({ person, record })} />
            ) : (
              <Skeleton className="h-80 w-full" />
            )}
          </div>
          <Button variant="outline" className="h-12 w-full" onClick={() => setTimes({ person, date: to < today ? to : today })}>Add a missing clock-in</Button>
        </DialogContent>
      </Dialog>
      {times && <TimesSheet of={times} onClose={() => setTimes(null)} />}
    </>
  );
}
