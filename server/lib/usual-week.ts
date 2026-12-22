/**
 * Changing the week someone normally works. A new week only counts from now on: every shift that has already
 * started is written down as it was, so last month's lateness doesn't change because someone's hours did.
 */
import { and, eq, gte, lte } from "drizzle-orm";
import { shiftTemplates, shifts, type Shift, type ShiftTemplate, type WeeklyContract } from "@shared/schema";
import { db } from "../db";
import { resolveShift, shiftInstants, templateStart } from "./scheduling";
import { addDays, dateRange, localDateKey, localWeekday, zonedTimeToUtc } from "./time";

/** How far back it's worth writing down. */
const YEAR = 366;

export async function setUsualWeek(person: { id: number; organizationId: number }, week: WeeklyContract, tz: string, changedBy: number, now = new Date()): Promise<ShiftTemplate[]> {
  const today = localDateKey(now, tz);
  return db.transaction(async (tx: typeof db) => {
    const old: ShiftTemplate[] = await tx.select().from(shiftTemplates).where(eq(shiftTemplates.userId, person.id));
    if (old.length) {
      const first = old.map((t) => templateStart(t, tz)).sort()[0];
      const from = first > addDays(today, -YEAR) ? first : addDays(today, -YEAR);
      if (from <= today) {
        const oneOffs: Shift[] = await tx.select().from(shifts).where(and(eq(shifts.userId, person.id), gte(shifts.date, from), lte(shifts.date, today)));
        const started = dateRange(from, today)
          .map((date) => resolveShift(person.id, date, old, oneOffs, tz))
          .filter((s) => s?.source === "contract" && new Date(s.startsAt) <= now);
        if (started.length) {
          await tx.insert(shifts).values(started.map((s) => ({ organizationId: person.organizationId, userId: person.id, date: s!.date, startTime: s!.startTime, endTime: s!.endTime, locationId: s!.locationId, status: "scheduled", createdBy: changedBy })));
        }
      }
      await tx.delete(shiftTemplates).where(eq(shiftTemplates.userId, person.id));
    }
    if (week.days.length === 0) return [];

    const weekday = localWeekday(zonedTimeToUtc(today, "12:00", tz), tz);
    return tx
      .insert(shiftTemplates)
      .values(
        week.days.map((d) => {
          const missedToday = d.dayOfWeek === weekday && shiftInstants(today, d.startTime, d.endTime, tz).startsAt <= now;
          const soonest = missedToday ? addDays(today, 1) : today;
          return {
            organizationId: person.organizationId,
            userId: person.id,
            dayOfWeek: d.dayOfWeek,
            startTime: d.startTime,
            endTime: d.endTime,
            locationId: d.locationId ?? null,
            effectiveFrom: week.effectiveFrom && week.effectiveFrom > soonest ? week.effectiveFrom : soonest,
            effectiveTo: week.effectiveTo ?? null,
          };
        }),
      )
      .returning();
  });
}
