/**
 * The made-up café people look round in the demo. Its last few weeks follow the team's usual hours, and today is
 * built around the moment someone opens it, so there's always somebody in, somebody late and somebody missing.
 * Nothing here touches the database.
 */
import { markToCheck, type Break } from "@shared/attendance";
import { DEMO } from "@shared/demo";
import { addDays, localDateKey, localParts, localWeekday, zonedTimeToUtc } from "./time";

/** Addresses nobody can own: .example is set aside for this. */
export const DEMO_DOMAIN = "riverside.example";

export const DEMO_CAFE = { name: DEMO.cafe, brandColor: "#0E6B5C" };
export const DEMO_SITES = [
  { name: "Riverside Café", address: "By the river", postcode: "TW20 0AE", latitude: "51.4441", longitude: "-0.5643", radiusMeters: 80 },
  { name: "Station kiosk", address: "On the platform", postcode: "TW20 9LB", latitude: "51.4296", longitude: "-0.5465", radiusMeters: 40 },
];

type Who = "jane" | "amara" | "ben" | "priya" | "sofia" | "kwame" | "lucy";
interface Person {
  key: Who;
  firstName: string;
  lastName: string;
  role: "admin" | "employee";
  /** Which of the sites they work at. The first is where they usually are. */
  sites: number[];
  /** Usual days, 0 = Sunday. */
  days: number[];
  start: string;
  end: string;
  how: "face" | "pin";
}
export const CAST: Person[] = [
  { key: "jane", firstName: "Jane", lastName: "Whitlock", role: "admin", sites: [], days: [], start: "", end: "", how: "pin" },
  { key: "amara", firstName: "Amara", lastName: "Okafor", role: "employee", sites: [0], days: [1, 2, 3, 4, 5], start: "08:00", end: "16:00", how: "face" },
  { key: "ben", firstName: "Ben", lastName: "Hughes", role: "employee", sites: [0], days: [1, 2, 4, 5, 6], start: "08:00", end: "14:00", how: "pin" },
  { key: "priya", firstName: "Priya", lastName: "Nair", role: "employee", sites: [0], days: [0, 2, 3, 4, 6], start: "08:00", end: "15:00", how: "face" },
  { key: "sofia", firstName: "Sofia", lastName: "Marchetti", role: "employee", sites: [1, 0], days: [1, 2, 3, 5, 6], start: "10:00", end: "17:00", how: "face" },
  { key: "kwame", firstName: "Kwame", lastName: "Mensah", role: "employee", sites: [1], days: [0, 2, 3, 4, 5], start: "12:00", end: "18:00", how: "pin" },
  { key: "lucy", firstName: "Lucy", lastName: "Barton", role: "employee", sites: [0], days: [0, 1, 2, 5, 6], start: "13:00", end: "18:00", how: "face" },
];
/** Who you are when you look round as staff: someone whose shift is about to start. */
export const DEMO_STAFF: Who = "amara";

export interface DemoShift { who: Who; date: string; startTime: string; endTime: string; status: "scheduled" | "cancelled" }
export interface DemoRecord { who: Who; date: string; clockInTime: Date; clockOutTime: Date | null; site: number; checkInMethod: "face" | "pin" | "manual"; notes: string | null; breaks: Break[] }

const DAYS_BACK = 27;
const MIN = 60_000;
const pad = (n: number) => String(n).padStart(2, "0");
/** Minutes after midnight as a clock shows them, carrying on past midnight. */
const clock = (m: number) => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;

/** The same "random" numbers every time, so the café always looks the way it was checked. */
function dice(seed: number) {
  let s = seed;
  return (from: number, to: number) => {
    s = (s * 16807) % 2147483647;
    return from + Math.floor((s / 2147483647) * (to - from + 1));
  };
}

function history(today: string, now: Date, tz: string): DemoRecord[] {
  const roll = dice(11);
  const out: DemoRecord[] = [];
  for (let back = DAYS_BACK; back >= 1; back--) {
    const date = addDays(today, -back);
    const weekday = localWeekday(zonedTimeToUtc(date, "12:00", tz), tz);
    for (const p of CAST) {
      if (!p.days.includes(weekday)) continue;
      const starts = zonedTimeToUtc(date, p.start, tz).getTime();
      const ends = zonedTimeToUtc(date, p.end, tz).getTime();
      const late = roll(1, 100) <= 7;
      const clockInTime = new Date(starts + (late ? roll(8, 19) : roll(-8, 3)) * MIN + roll(0, 59) * 1000);
      const clockOutTime = new Date(ends + roll(-2, 9) * MIN + roll(0, 59) * 1000);
      const breaks: Break[] = [];
      if (ends - starts >= 6 * 60 * MIN) {
        const from = (starts + ends) / 2 + roll(-40, 25) * MIN;
        breaks.push({ from: new Date(from).toISOString(), to: new Date(from + roll(26, 33) * MIN).toISOString(), paid: false });
      }
      out.push({ who: p.key, date, clockInTime, clockOutTime, site: p.sites[0], checkInMethod: p.how, notes: null, breaks });
    }
  }
  // Two things every manager meets: a phone that was flat, and someone who clocked out on the way home
  const byHand = out.filter((r) => r.who === "ben").at(-2);
  if (byHand) Object.assign(byHand, { checkInMethod: "manual", notes: "Phone was flat. He was here to open up." });
  const onTheWay = out.filter((r) => r.who === "kwame").at(-1);
  if (onTheWay) onTheWay.notes = markToCheck("Clocked out 1.3 km away from Station kiosk.");
  return out.filter((r) => r.clockOutTime! <= now);
}

export function cafe(now: Date, tz: string): { shifts: DemoShift[]; records: DemoRecord[] } {
  const today = localDateKey(now, tz);
  const midnight = zonedTimeToUtc(today, "00:00", tz).getTime();
  const { hour, minute } = localParts(now, tz);
  const m = hour * 60 + minute;
  const back = (minutes: number, step: number) => Math.max(0, Math.floor((m - minutes) / step) * step);
  const ahead = (minutes: number, step: number) => Math.min(23 * 60 + 45, Math.ceil((m + minutes) / step) * step);

  const shifts: DemoShift[] = [];
  const records = history(today, now, tz);
  /** Puts someone on today, and has them arrive this many minutes after their shift starts, if that's already happened. */
  const on = (who: Who, start: number, hours: number, arrives?: number, breakFrom?: number) => {
    shifts.push({ who, date: today, startTime: clock(start), endTime: clock(start + hours * 60), status: "scheduled" });
    if (arrives === undefined) return;
    const p = CAST.find((x) => x.key === who)!;
    // Counted from the time on the clock, so it's right on the days the clocks change
    const clockInTime = new Date(Math.max(midnight, zonedTimeToUtc(today, clock(start), tz).getTime() + arrives * MIN) + 20_000);
    if (clockInTime >= now) return;
    const from = breakFrom === undefined ? null : new Date(now.getTime() - breakFrom * MIN);
    records.push({
      who, date: today, clockInTime, clockOutTime: null, site: p.sites[0], checkInMethod: p.how, notes: null,
      breaks: from && from > clockInTime ? [{ from: from.toISOString(), to: null, paid: false }] : [],
    });
  };

  on("priya", back(180, 30), 8, -4);
  on("sofia", back(210, 30), 7, -2);
  on("ben", back(120, 30), 6, 12);
  on("kwame", back(240, 30), 8, 1, 9);
  on("lucy", back(25, 15), 5); // should be here by now, and isn't
  on("amara", ahead(4, 15), 8); // you
  return { shifts, records };
}
