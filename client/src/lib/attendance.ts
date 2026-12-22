import type { AttendanceRecord } from "@shared/schema";
import { MAX_SHIFT_HOURS, wholeMinutes } from "@shared/attendance";

export type ClockIn = Omit<AttendanceRecord, "clockInTime" | "clockOutTime"> & {
  clockInTime: string;
  clockOutTime: string | null;
  schedule: {
    scheduledStart: string | null;
    scheduledEnd: string | null;
    status: "upcoming" | "on_time" | "late" | "no_show" | "unscheduled";
    lateMinutes: number;
    leftEarlyMinutes: number;
  } | null;
};

/** Minutes worked, counted between the times as they're shown, so a card always adds up. An open clock-in counts up to now. */
export function minutesOf(r: Pick<ClockIn, "clockInTime" | "clockOutTime">): number {
  const from = new Date(r.clockInTime).getTime();
  const to = r.clockOutTime ? new Date(r.clockOutTime).getTime() : Math.min(Date.now(), from + MAX_SHIFT_HOURS * 3600_000);
  return Math.max(0, wholeMinutes(to) - wholeMinutes(from));
}
export const totalMinutes = (records: ClockIn[]) => records.reduce((sum, r) => sum + minutesOf(r), 0);
