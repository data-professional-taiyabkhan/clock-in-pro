import { useQuery } from "@tanstack/react-query";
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
export const useRota = (from: string, to: string, live = false) =>
  useQuery<Rota>({
    queryKey: [ROTA, from, to],
    queryFn: () => apiRequest(`/api/rota?from=${from}&to=${to}`),
    placeholderData: (old) => old,
    ...(live ? { refetchInterval: 60_000, refetchOnWindowFocus: "always" as const, staleTime: 0 } : { staleTime: 60_000 }),
  });
export const useHours = (from: string, to: string, live = false) =>
  useQuery<ClockIn[]>({
    queryKey: [HOURS, from, to],
    queryFn: () => apiRequest(`/api/attendance?from=${from}&to=${to}`),
    placeholderData: (old) => old,
    ...(live ? { refetchInterval: 60_000, refetchOnWindowFocus: "always" as const, staleTime: 0 } : { staleTime: 30_000 }),
  });

export const refreshRota = () => refresh(ROTA, USUAL, HOURS);
export const refreshHours = () => refresh(HOURS, ROTA);
export const refreshStaff = () => refresh(STAFF, PAIRS, ROTA, "/api/billing/status");

export const onRota = (cell?: Cell | null) => (cell?.shift && cell.shift.status !== "cancelled" ? cell.shift : null);
export const employeesOf = (staff?: SafeUser[]) => (staff ?? []).filter((u) => u.isActive && u.role === "employee");
