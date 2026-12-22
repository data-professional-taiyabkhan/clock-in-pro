import { useState } from "react";
import type { SafeUser } from "@/lib/types";
import { fullName } from "@/lib/types";
import { Choices, PageHead } from "@/components/app/kit";
import { TimeCard } from "@/components/app/time-card";
import { Skeleton } from "@/components/ui/skeleton";
import { addDays, daysBetween, endOfMonth, startOfMonth, startOfWeek } from "@/lib/dates";
import { dateKeyOf, howLong, span } from "@/lib/format";
import { totalMinutes } from "@/lib/attendance";
import { useMyHours } from "./data";

type Period = "week" | "last-week" | "month" | "last-month";

export function HoursTab({ user }: { user: SafeUser }) {
  const [period, setPeriod] = useState<Period>("week");
  const today = dateKeyOf(Date.now());
  const monday = startOfWeek(today);
  const lastMonth = startOfMonth(addDays(startOfMonth(today), -1));
  const [from, to] = {
    week: [monday, addDays(monday, 6)],
    "last-week": [addDays(monday, -7), addDays(monday, -1)],
    month: [startOfMonth(today), endOfMonth(today)],
    "last-month": [lastMonth, endOfMonth(lastMonth)],
  }[period];
  const { data } = useMyHours(from, to);
  const weekly = period === "week" || period === "last-week";

  return (
    <>
      <PageHead title={data ? `${howLong(totalMinutes(data))} worked` : "Your hours"} />
      <Choices<Period>
        label="Period"
        className="mt-5"
        value={period}
        onChange={setPeriod}
        options={[{ value: "week", label: "This week" }, { value: "last-week", label: "Last week" }, { value: "month", label: "This month" }, { value: "last-month", label: "Last month" }]}
      />
      {data ? (
        <TimeCard className="mt-5" name={fullName(user)} period={span(from, to)} records={data} days={weekly ? daysBetween(from, to).filter((d) => d <= today) : undefined} />
      ) : (
        <Skeleton className="mt-5 h-96 w-full" />
      )}
      <p className="mt-5 text-[15px] leading-relaxed text-muted-foreground">Something not right? Tell your manager. They can change the times, and the card keeps a note of what it said before.</p>
    </>
  );
}
