import type { AttendanceRecord } from "@shared/schema";
import { breakMinutes, workedMinutes } from "@shared/attendance";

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

/** Minutes to pay for. An open clock-in counts up to now. */
export const minutesOf = (r: ClockIn) => workedMinutes(r);
export const totalMinutes = (records: ClockIn[]) => records.reduce((sum, r) => sum + minutesOf(r), 0);
/** Minutes of break that aren't paid. */
export const unpaidMinutes = (r: ClockIn) => r.breaks.reduce((sum, b) => sum + (b.paid ? 0 : breakMinutes(b, r)), 0);
/** When they last walked in: at the start, or back from a break. */
export const cameInAt = (r: Pick<ClockIn, "clockInTime" | "breaks">) => r.breaks[r.breaks.length - 1]?.to ?? r.clockInTime;
