/** Closes clock-ins left open longer than any shift, and flags them so a manager puts in the real finish time. */
import { MAX_SHIFT_HOURS, currentBreak, endBreaks, markToCheck } from "@shared/attendance";
import { storage } from "../storage";

const HOUR = 60 * 60 * 1000;

export async function closeForgotten(): Promise<void> {
  try {
    const forgotten = await storage.getOpenAttendanceRecords(new Date(Date.now() - MAX_SHIFT_HOURS * HOUR));
    for (const record of forgotten) {
      const end = new Date(new Date(record.clockInTime).getTime() + MAX_SHIFT_HOURS * HOUR);
      const what = currentBreak(record) ? "Went on a break and never came back" : "Didn't clock out";
      await storage.updateAttendanceRecord(record.id, {
        clockOutTime: end,
        breaks: endBreaks(record.breaks, end),
        notes: markToCheck(`${what}, so the app closed this after ${MAX_SHIFT_HOURS} hours. Put in the real finish time.`),
      });
    }
    if (forgotten.length) console.log(`[auto-clockout] closed ${forgotten.length} forgotten clock-in(s)`);
  } catch (error) {
    console.error("[auto-clockout] failed:", error);
  }
}

export function startAutoClockoutJob(): void {
  setTimeout(closeForgotten, 15_000);
  // Four times a day is plenty: the app already ignores a clock-in this old, and every run wakes the database
  setInterval(closeForgotten, 6 * HOUR);
}
