import { useMemo, useState } from "react";
import { format } from "date-fns";
import { Clock, Download } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { AvatarInitials } from "@/components/ui/avatar-initials";
import { Skeleton } from "@/components/ui/skeleton";
import { fullName } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useAttendance, useEmployees } from "./use-admin-data";
import { addDays, keyToDate, minutesToHours, startOfWeek, todayKey } from "@/lib/dates";

export function hoursBetween(a: string | Date, b?: string | Date | null) {
  if (!b) return null;
  const ms = new Date(b).getTime() - new Date(a).getTime();
  return Math.max(0, Math.round((ms / 36e5) * 100) / 100);
}

export function scheduleTone(status?: string | null) {
  switch (status) {
    case "late":
      return "bg-warning/15 text-warning";
    case "on_time":
      return "bg-success/10 text-success";
    case "no_show":
      return "bg-destructive/10 text-destructive";
    case "unscheduled":
      return "bg-info/10 text-info";
    default:
      return "bg-muted text-muted-foreground";
  }
}

type PeriodId = "week" | "lastWeek" | "month" | "lastMonth" | "all";
const PERIODS: { id: PeriodId; label: string }[] = [
  { id: "week", label: "This week" },
  { id: "lastWeek", label: "Last week" },
  { id: "month", label: "This month" },
  { id: "lastMonth", label: "Last month" },
  { id: "all", label: "All time" },
];

/** Inclusive YYYY-MM-DD range for a period, or null for "all time". */
function periodRange(id: PeriodId): [string, string] | null {
  const today = todayKey();
  const [y, m] = today.split("-").map(Number);
  const pad = (n: number) => String(n).padStart(2, "0");
  const monthStart = (yy: number, mm: number) => `${yy}-${pad(mm)}-01`;
  const monthEnd = (yy: number, mm: number) => `${yy}-${pad(mm)}-${pad(new Date(yy, mm, 0).getDate())}`;
  switch (id) {
    case "week": {
      const start = startOfWeek(today);
      return [start, addDays(start, 6)];
    }
    case "lastWeek": {
      const start = addDays(startOfWeek(today), -7);
      return [start, addDays(start, 6)];
    }
    case "month":
      return [monthStart(y, m), monthEnd(y, m)];
    case "lastMonth": {
      const py = m === 1 ? y - 1 : y;
      const pm = m === 1 ? 12 : m - 1;
      return [monthStart(py, pm), monthEnd(py, pm)];
    }
    default:
      return null;
  }
}

/** CSV cell: quoted when needed, and never starting with a spreadsheet formula character. */
function csvCell(value: unknown): string {
  let text = value == null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function downloadCsv(filename: string, rows: unknown[][]) {
  const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  // BOM so Excel opens it as UTF-8 (names with accents stay intact)
  const blob = new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function AttendanceTab() {
  const { data: records = [], isLoading } = useAttendance();
  const { data: employees = [] } = useEmployees();
  const [period, setPeriod] = useState<PeriodId>("week");
  const byId = new Map(employees.map((e) => [e.id, e]));
  const range = periodRange(period);

  const filtered = useMemo(
    () => (range ? records.filter((r: any) => r.date >= range[0] && r.date <= range[1]) : records),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [records, period],
  );
  const totalHours = filtered.reduce((sum: number, r: any) => sum + (hoursBetween(r.clockInTime, r.clockOutTime) ?? 0), 0);

  const exportCsv = () => {
    const header = ["Employee", "Email", "Date", "Scheduled start", "Scheduled end", "Clock in", "Clock out", "Hours", "Status", "Late (min)", "Left early (min)", "Method"];
    const rows = [...filtered]
      .sort((a: any, b: any) => (a.date === b.date ? String(a.clockInTime).localeCompare(String(b.clockInTime)) : a.date.localeCompare(b.date)))
      .map((r: any) => {
        const emp = byId.get(r.userId);
        const sch = r.schedule;
        return [
          fullName(emp) || "Unknown",
          emp?.email ?? "",
          r.date,
          sch?.scheduledStart ? format(new Date(sch.scheduledStart), "HH:mm") : "",
          sch?.scheduledEnd ? format(new Date(sch.scheduledEnd), "HH:mm") : "",
          format(new Date(r.clockInTime), "HH:mm"),
          r.clockOutTime ? format(new Date(r.clockOutTime), "HH:mm") : "",
          hoursBetween(r.clockInTime, r.clockOutTime) ?? "",
          sch ? sch.label : "Unscheduled",
          sch?.lateMinutes ?? 0,
          sch?.leftEarlyMinutes ?? 0,
          r.checkInMethod || "face",
        ];
      });
    const suffix = range ? `${range[0]}_to_${range[1]}` : "all";
    downloadCsv(`attendance_${suffix}.csv`, [header, ...rows]);
  };

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Clock className="h-5 w-5 text-primary" /> Attendance
          </CardTitle>
          <CardDescription>Clock-ins compared with each person's scheduled shift. Export a period for payroll.</CardDescription>
        </div>
        <Button variant="outline" onClick={exportCsv} disabled={filtered.length === 0}>
          <Download className="h-4 w-4" /> Export CSV
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {PERIODS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriod(p.id)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                period === p.id ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:border-primary/40 hover:text-foreground",
              )}
            >
              {p.label}
            </button>
          ))}
          <span className="ml-auto text-xs text-muted-foreground">
            {filtered.length} record{filtered.length === 1 ? "" : "s"} · {Math.round(totalHours * 100) / 100}h worked
          </span>
        </div>
        {isLoading ? (
          <Skeleton className="h-32 w-full" />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Clock />}
            title={records.length === 0 ? "No attendance yet" : "Nothing in this period"}
            description={records.length === 0 ? "Clock-ins will appear here as soon as staff start using the app." : "Pick another period above to see earlier clock-ins."}
          />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Employee</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Scheduled</TableHead>
                  <TableHead>In</TableHead>
                  <TableHead>Out</TableHead>
                  <TableHead>Hours</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Method</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.slice(0, 200).map((r: any) => {
                  const emp = byId.get(r.userId);
                  const hrs = hoursBetween(r.clockInTime, r.clockOutTime);
                  const sch = r.schedule;
                  return (
                    <TableRow key={r.id}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <AvatarInitials name={fullName(emp) || "?"} className="h-8 w-8" />
                          <span className="font-medium">{fullName(emp) || "Unknown"}</span>
                        </div>
                      </TableCell>
                      <TableCell>{format(keyToDate(r.date), "EEE d MMM")}</TableCell>
                      <TableCell className="tabular-nums text-muted-foreground">
                        {sch?.scheduledStart ? `${format(new Date(sch.scheduledStart), "HH:mm")}–${format(new Date(sch.scheduledEnd), "HH:mm")}` : "—"}
                      </TableCell>
                      <TableCell className="tabular-nums">{format(new Date(r.clockInTime), "HH:mm")}</TableCell>
                      <TableCell className="tabular-nums">{r.clockOutTime ? format(new Date(r.clockOutTime), "HH:mm") : <span className="text-success">On shift</span>}</TableCell>
                      <TableCell className="tabular-nums">{hrs != null ? `${hrs}h` : "—"}</TableCell>
                      <TableCell>
                        <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium", scheduleTone(sch?.status))}>
                          {sch ? sch.label : "Unscheduled"}
                          {sch?.leftEarlyMinutes > 0 && ` · left ${minutesToHours(sch.leftEarlyMinutes)} early`}
                        </span>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="capitalize">
                          {r.checkInMethod || "face"}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
