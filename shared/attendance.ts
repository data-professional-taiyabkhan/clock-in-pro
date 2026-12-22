/** A note that starts with this mark needs a manager to look at it. Screens show a flag instead of the mark. */
const CHECK = "! ";
export const markToCheck = (note: string) => CHECK + note;
export const needsCheck = (note?: string | null) => !!note?.startsWith(CHECK);
export const plainNote = (note?: string | null) => (needsCheck(note) ? note!.slice(CHECK.length) : note ?? "");
/** Clock-ins still open after this long are closed by the app. */
export const MAX_SHIFT_HOURS = 14;
/** Clocks show whole minutes, so everything is counted in them: 14:05:59 is still 14:05. */
export const wholeMinutes = (t: number) => Math.floor(t / 60_000);
