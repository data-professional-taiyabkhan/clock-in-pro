import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Clock, Calendar, TrendingUp, User } from "lucide-react";
import { format } from "date-fns";

interface PersonalAnalytics {
  period: string;
  startDate: string;
  endDate: string;
  summary: {
    totalHours: number;
    totalWholeHours: number;
    totalMinutes: number;
    totalSeconds: number;
    totalDays: number;
    averageHoursPerDay: number;
    isCurrentlyWorking: boolean;
    currentSessionStart: string | null;
  };
  dailyRecords: Array<{
    id: number;
    date: string;
    clockInTime: string;
    clockOutTime: string | null;
    hoursWorked: number;
    minutesWorked: number;
    secondsWorked: number;
    totalHours: number;
    isCurrentlyWorking: boolean;
    clockInFormatted: string;
    clockOutFormatted: string | null;
    sessions?: Array<{ in: string; out: string | null }>;
    dateFormatted: string;
    notes: string | null;
  }>;
}

/** "09:00–12:30, 13:00–17:05" in local time; an open session shows "now". */
function formatSessions(sessions: Array<{ in: string; out: string | null }>): string {
  return sessions
    .map((s) => `${format(new Date(s.in), "HH:mm")}–${s.out ? format(new Date(s.out), "HH:mm") : "now"}`)
    .join(", ");
}

/** The server sends ISO timestamps (comma-separated when there were several sessions). Show them as local HH:mm. */
function formatTimes(list: string | null): string {
  if (!list) return "";
  return list
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => {
      const d = new Date(t);
      return Number.isNaN(d.getTime()) ? t : format(d, "HH:mm");
    })
    .join(", ");
}

export function EmployeeAnalyticsDashboard() {
  const [selectedPeriod, setSelectedPeriod] = useState("week");

  const { data: analytics, isLoading } = useQuery<PersonalAnalytics>({
    queryKey: ['/api/analytics/personal', selectedPeriod],
    queryFn: async () => {
      const response = await fetch(`/api/analytics/personal?period=${selectedPeriod}`);
      if (!response.ok) throw new Error('Failed to fetch analytics');
      return response.json();
    }
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <Card key={i}>
              <CardHeader className="animate-pulse">
                <div className="h-4 bg-muted rounded w-3/4"></div>
                <div className="h-8 bg-muted rounded w-1/2"></div>
              </CardHeader>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  if (!analytics) {
    return <div>Failed to load analytics</div>;
  }

  const periodLabels = {
    week: "This Week",
    month: "This Month", 
    lastMonth: "Last Month"
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">My Work Hours</h2>
          <p className="text-muted-foreground">
            Track your attendance and working hours
          </p>
        </div>
        <div className="flex space-x-2">
          {Object.entries(periodLabels).map(([period, label]) => (
            <Button
              key={period}
              variant={selectedPeriod === period ? "default" : "outline"}
              onClick={() => setSelectedPeriod(period)}
              size="sm"
            >
              {label}
            </Button>
          ))}
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Hours</CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {analytics.summary.totalWholeHours}h {analytics.summary.totalMinutes}m
            </div>
            <p className="text-xs text-muted-foreground">
              {analytics.summary.totalHours.toFixed(2)} hours in total
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Days Worked</CardTitle>
            <Calendar className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{analytics.summary.totalDays}</div>
            <p className="text-xs text-muted-foreground">
              {format(new Date(analytics.startDate), 'd MMM')} – {format(new Date(analytics.endDate), 'd MMM')}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Average/Day</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{analytics.summary.averageHoursPerDay}h</div>
            <p className="text-xs text-muted-foreground">
              Per working day
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Status</CardTitle>
            <User className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {analytics.summary.isCurrentlyWorking ? (
                <Badge variant="default" className="bg-success/10 text-success border-transparent">Working</Badge>
              ) : (
                <Badge variant="secondary">Off duty</Badge>
              )}
            </div>
            {analytics.summary.currentSessionStart && (
              <p className="text-xs text-muted-foreground">
                Since {format(new Date(analytics.summary.currentSessionStart), 'HH:mm')}
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Detailed Records */}
      <Card>
        <CardHeader>
          <CardTitle>Daily Time Records</CardTitle>
          <CardDescription>
            Detailed breakdown of your daily attendance for {periodLabels[selectedPeriod as keyof typeof periodLabels]}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {analytics.dailyRecords.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                No attendance records for this period
              </div>
            ) : (
              analytics.dailyRecords.map((record) => (
                <div
                  key={record.id}
                  className="flex items-center justify-between p-4 rounded-lg border bg-card"
                >
                  <div className="flex items-center space-x-4">
                    <div>
                      <p className="font-medium">{record.dateFormatted}</p>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                        {record.sessions?.length ? (
                          <span>{formatSessions(record.sessions)}</span>
                        ) : (
                          <>
                            <span>In: {formatTimes(record.clockInFormatted)}</span>
                            {record.clockOutFormatted && (
                              <>
                                <span>•</span>
                                <span>Out: {formatTimes(record.clockOutFormatted)}</span>
                              </>
                            )}
                          </>
                        )}
                        {record.isCurrentlyWorking && (
                          <Badge variant="outline" className="text-success border-success/40">
                            Currently Working
                          </Badge>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="font-medium">
                      {record.hoursWorked}h {record.minutesWorked}m
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {record.totalHours.toFixed(2)} hours
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}