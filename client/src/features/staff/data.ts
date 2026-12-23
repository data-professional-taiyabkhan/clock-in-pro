import { useQuery } from "@tanstack/react-query";
import { fetchAhead } from "@/lib/ahead";
import { apiRequest } from "@/lib/queryClient";
import { addDays, startOfWeek } from "@/lib/dates";
import { dateKeyOf } from "@/lib/format";
import type { ClockIn } from "@/lib/attendance";

export interface Shift {
  date: string;
  startTime: string;
  endTime: string;
  locationId: number | null;
  status: "scheduled" | "cancelled";
  notes?: string | null;
  startsAt: string;
  endsAt: string;
}
export interface ShiftDay {
  date: string;
  shift: Shift | null;
  evaluation: { status: string; lateMinutes: number; workedMinutes: number; clockInAt: string | null; clockOutAt: string | null } | null;
}
export interface MyShifts { today: string; days: ShiftDay[] }

export interface TodayState {
  records: ClockIn[];
  activeRecord: ClockIn | null;
  isClockedIn: boolean;
  hasForgottenClockOut: boolean;
}

export const TODAY = "/api/attendance/today";
export const MY_SHIFTS = "/api/my-shifts";
export const MY_HOURS = "/api/attendance/mine";

export const useToday = () => useQuery<TodayState>({ queryKey: [TODAY], refetchInterval: 60_000, refetchOnWindowFocus: "always", staleTime: 0 });

const MY_SITES = "/api/my-locations";
/** This week and the three after it. */
const shiftsAhead = () => {
  const from = startOfWeek(dateKeyOf(Date.now()));
  const to = addDays(from, 27);
  return { queryKey: [MY_SHIFTS, from, to], queryFn: () => apiRequest(`/api/my-shifts?from=${from}&to=${to}`) };
};
const hoursFor = (from: string, to: string) => ({ queryKey: [MY_HOURS, from, to], queryFn: () => apiRequest(`/api/attendance?from=${from}&to=${to}&mine=1`) });

export const useMyShifts = () => useQuery<MyShifts>({ ...shiftsAhead(), refetchOnWindowFocus: "always", staleTime: 60_000 });
export const useMySites = () => useQuery<{ id: number; name: string; radiusMeters: number }[]>({ queryKey: [MY_SITES] });
export const useMyHours = (from: string, to: string) => useQuery<ClockIn[]>({ ...hoursFor(from, to), refetchOnWindowFocus: "always", staleTime: 30_000 });

/** What the clock needs, and then what the other tabs open on, so none of them has to start empty. */
export function staffAhead() {
  const monday = startOfWeek(dateKeyOf(Date.now()));
  fetchAhead([TODAY], [MY_SITES], shiftsAhead());
  return () => fetchAhead(hoursFor(monday, addDays(monday, 6)), hoursFor(addDays(monday, -7), addDays(monday, -1)));
}

export const working = (d?: ShiftDay | null): Shift | null => (d?.shift && d.shift.status !== "cancelled" ? d.shift : null);
