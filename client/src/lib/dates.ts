/** Days as "2026-12-22" keys, so nothing depends on the time zone of the device. */
const at = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const DAY = 86_400_000;
const keyAt = (t: number) => new Date(t).toISOString().slice(0, 10);

export const addDays = (key: string, days: number) => keyAt(at(key) + days * DAY);
/** 0 = Sunday */
export const weekdayOf = (key: string) => new Date(at(key)).getUTCDay();
export const startOfWeek = (key: string) => addDays(key, -((weekdayOf(key) + 6) % 7));
export const startOfMonth = (key: string) => `${key.slice(0, 7)}-01`;
export const endOfMonth = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  return keyAt(Date.UTC(y, m, 0));
};
export const daysBetween = (from: string, to: string) => {
  const days: string[] = [];
  for (let t = at(from); t <= at(to); t += DAY) days.push(keyAt(t));
  return days;
};

export const WEEKDAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** Monday first. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
