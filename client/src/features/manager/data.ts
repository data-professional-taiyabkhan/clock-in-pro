import { useQuery } from "@tanstack/react-query";
import { fetchAhead } from "@/lib/ahead";
import { addDays, endOfMonth, startOfMonth, startOfWeek } from "@/lib/dates";
import { dateKeyOf } from "@/lib/format";
import { apiRequest } from "@/lib/queryClient";
import { refresh } from "@/lib/session";
import type { ClockIn } from "@/lib/attendance";
import type { Location, SafeUser } from "@/lib/types";

export interface Shift {
  date: string;
  startTime: string;
  endTime: string;
  locationId: number | null;
  /** From their usual hours, or put in for this one day. */
  source: "contract" | "shift";
  status: "scheduled" | "cancelled";
  shiftId?: number;
  notes?: string | null;
  startsAt: string;
  endsAt: string;
  overnight: boolean;
}
export interface Cell {
  shift: Shift | null;
  evaluation: {
    status: "upcoming" | "on_time" | "late" | "no_show" | "unscheduled";
    lateMinutes: number;
    leftEarlyMinutes: number;
    onShiftNow: boolean;
    /** Still on shift, but on a break since then. */
    onBreakSince: string | null;
    clockInAt: string | null;
    clockOutAt: string | null;
    workedMinutes: number;
  } | null;
}
export interface RotaPerson { id: number; firstName: string; lastName: string; role: string; hasContract: boolean; days: Record<string, Cell> }
export interface Rota { from: string; to: string; today: string; graceMinutes: number; days: string[]; employees: RotaPerson[] }
export interface UsualHours { days: { dayOfWeek: number; startTime: string; endTime: string; locationId: number | null }[]; effectiveFrom: string | null; effectiveTo: string | null }

export const STAFF = "/api/employees";
export const SITES = "/api/locations";
export const PAIRS = "/api/employee-locations";
export const ROTA = "/api/rota";
export const USUAL = "/api/schedules/contracts";
export const HOURS = "/api/attendance/all";

export const useStaff = () => useQuery<SafeUser[]>({ queryKey: [STAFF] });
export const useSites = () => useQuery<Location[]>({ queryKey: [SITES] });
/** Who works where. */
export const usePairs = () => useQuery<{ userId: number; locationId: number }[]>({ queryKey: [PAIRS] });
export const useUsualHours = () => useQuery<{ contracts: Record<number, UsualHours> }>({ queryKey: [USUAL] });
const rotaFor = (from: string, to: string) => ({ queryKey: [ROTA, from, to], queryFn: () => apiRequest(`/api/rota?from=${from}&to=${to}`) });
const hoursFor = (from: string, to: string) => ({ queryKey: [HOURS, from, to], queryFn: () => apiRequest(`/api/attendance?from=${from}&to=${to}`) });
export const useRota = (from: string, to: string, live = false) =>
  useQuery<Rota>({
    ...rotaFor(from, to),
    placeholderData: (old) => old,
    ...(live ? { refetchInterval: 60_000, refetchOnWindowFocus: "always" as const, staleTime: 0 } : { staleTime: 60_000 }),
  });
export const useHours = (from: string, to: string, live = false) =>
  useQuery<ClockIn[]>({
    ...hoursFor(from, to),
    placeholderData: (old) => old,
    ...(live ? { refetchInterval: 60_000, refetchOnWindowFocus: "always" as const, staleTime: 0 } : { staleTime: 30_000 }),
  });

/** What Today needs, and then what every other tab opens on, so none of them has to start empty. */
export function managerAhead() {
  const today = dateKeyOf(Date.now());
  const monday = startOfWeek(today);
  fetchAhead([STAFF], [SITES], [PAIRS], [USUAL], rotaFor(addDays(today, -1), today), hoursFor(addDays(today, -14), today));
  return () => fetchAhead(rotaFor(monday, addDays(monday, 6)), hoursFor(monday, addDays(monday, 6)), rotaFor(addDays(monday, 7), addDays(monday, 13)), hoursFor(addDays(monday, -7), addDays(monday, -1)), hoursFor(startOfMonth(today), endOfMonth(today)));
}

export const refreshRota = () => refresh(ROTA, USUAL, HOURS);
export const refreshHours = () => refresh(HOURS, ROTA);
export const refreshStaff = () => refresh(STAFF, PAIRS, ROTA, "/api/billing/status");

export const onRota = (cell?: Cell | null) => (cell?.shift && cell.shift.status !== "cancelled" ? cell.shift : null);
export const employeesOf = (staff?: SafeUser[]) => (staff ?? []).filter((u) => u.isActive && u.role === "employee");
