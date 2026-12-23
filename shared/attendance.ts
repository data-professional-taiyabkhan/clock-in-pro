/** A note that starts with this mark needs a manager to look at it. Screens show a flag instead of the mark. */
const CHECK = "! ";
export const markToCheck = (note: string) => CHECK + note;
export const needsCheck = (note?: string | null) => !!note?.startsWith(CHECK);
export const plainNote = (note?: string | null) => (needsCheck(note) ? note!.slice(CHECK.length) : note ?? "");
/** Clock-ins still open after this long are closed by the app. */
export const MAX_SHIFT_HOURS = 14;
/** Clocks show whole minutes, so everything is counted in them: 14:05:59 is still 14:05. */
export const wholeMinutes = (t: number) => Math.floor(t / 60_000);

/** What a workplace does about breaks: they come off the hours, they count, or nobody records them. */
export const BREAK_RULES = ["unpaid", "paid", "off"] as const;
export type BreakRule = (typeof BREAK_RULES)[number];

/** A break during a shift. Whether it's paid is settled when it starts, so changing the rule never changes hours already worked. */
export interface Break {
  from: string;
  /** null while they're on it. */
  to: string | null;
  paid: boolean;
}

type When = Date | string;
export interface Worked {
  clockInTime: When;
  clockOutTime: When | null;
  breaks: Break[];
}

const at = (t: When) => new Date(t).getTime();
const minutes = (from: number, to: number) => Math.max(0, wholeMinutes(to) - wholeMinutes(from));
/** Where the counting stops: when they left, or now, or the longest a shift can be. */
const until = (r: Worked, now: number) => (r.clockOutTime ? at(r.clockOutTime) : Math.min(now, at(r.clockInTime) + MAX_SHIFT_HOURS * 3600_000));

export const breakMinutes = (b: Break, r: Worked, now = Date.now()) => minutes(at(b.from), b.to ? at(b.to) : until(r, now));
/** Minutes to pay for, counted between the times as they're shown so a card always adds up. Unpaid breaks come off. */
export const workedMinutes = (r: Worked, now = Date.now()) =>
  Math.max(0, minutes(at(r.clockInTime), until(r, now)) - r.breaks.reduce((sum, b) => sum + (b.paid ? 0 : breakMinutes(b, r, now)), 0));
/** The break they're on right now. */
export const currentBreak = (r?: Worked | null) => (r && !r.clockOutTime ? r.breaks.find((b) => !b.to) : undefined);
export const endBreaks = (breaks: Break[], when: Date) => breaks.map((b) => (b.to ? b : { ...b, to: when.toISOString() }));
