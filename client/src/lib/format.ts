/** Every time on screen is in the business's own time zone, wherever the person looking at it is. */
let zone = "Europe/London";
export const setTimeZone = (tz?: string | null) => { if (tz) zone = tz; };

type When = Date | string | number;

/** "07:55" */
export const hhmm = (d: When) => new Date(d).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: zone });
/** Minutes since midnight. */
export const minuteOfDay = (d: When) => { const [h, m] = hhmm(d).split(":").map(Number); return h * 60 + m; };
/** "2026-12-22" */
export const dateKeyOf = (d: When) => new Date(d).toLocaleDateString("en-CA", { timeZone: zone });

const day = (key: string) => new Date(`${key}T12:00:00Z`);
const say = (key: string, options: Intl.DateTimeFormatOptions) => day(key).toLocaleDateString("en-GB", { ...options, timeZone: "UTC" });
/** "Tue" */
export const shortDay = (key: string) => say(key, { weekday: "short" });
/** "Tuesday" */
export const longDay = (key: string) => say(key, { weekday: "long" });
/** "22" */
export const dayNumber = (key: string) => say(key, { day: "numeric" });
/** "22 Dec" */
export const shortDate = (key: string) => say(key, { day: "numeric", month: "short" });
/** "Tuesday 22 December" */
export const fullDate = (key: string) => say(key, { weekday: "long", day: "numeric", month: "long" });
/** "21 to 27 December" */
export function span(from: string, to: string): string {
  const sameMonth = from.slice(0, 7) === to.slice(0, 7);
  return `${say(from, sameMonth ? { day: "numeric" } : { day: "numeric", month: "long" })} to ${say(to, { day: "numeric", month: "long" })}`;
}

/** "45 min", "8 h", "7 h 45 min" */
export function howLong(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return h === 0 ? `${rest} min` : rest === 0 ? `${h} h` : `${h} h ${rest} min`;
}
/** Hours the way payroll wants them: 7.75 */
export const payHours = (minutes: number) => (Math.round((minutes / 60) * 100) / 100).toFixed(2).replace(/0$/, "");

export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** "Ada", "Ada and Ben", "Ada, Ben and Cal" */
export const list = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);
export const pounds = (n: number) => `£${n.toFixed(2)}`;
