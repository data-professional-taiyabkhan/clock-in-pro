/**
 * What Clock-In Pro costs. The website, the emails, the terms and Stripe all read it from here,
 * so changing a number here changes it everywhere. Everything is in pence.
 */
export type Plan = "monthly" | "annual";

export interface Price {
  /** What a business pays however small its team is. 0: there's no such thing, everyone is paid for one by one. */
  base: number;
  /** How many people the base covers. */
  covers: number;
  /** What each person after that adds. */
  each: number;
}
export type PriceList = Record<Plan, Price>;

export const PRICES: PriceList = {
  monthly: { base: 0, covers: 0, each: 350 },
  annual: { base: 0, covers: 0, each: 3600 },
};

const PERIOD: Record<Plan, "month" | "year"> = { monthly: "month", annual: "year" };
const people = (n: number) => (n === 1 ? "1 person" : `${n} people`);

/** £3.50, or £15 when there are no pence. `exact` always shows them. */
export function pounds(pence: number, exact = false): string {
  const digits = exact || pence % 100 ? 2 : 0;
  return `£${(pence / 100).toLocaleString("en-GB", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

/** What a team of this size pays each month, or each year. */
export function bill(plan: Plan, team: number, prices = PRICES): number {
  const p = prices[plan];
  return p.base + Math.max(0, team - p.covers) * p.each;
}

/** The same, line by line, as on a receipt. */
export function billLines(plan: Plan, team: number, prices = PRICES): [what: string, pence: number][] {
  const p = prices[plan];
  if (!p.base) return [[`${people(team)} at ${pounds(p.each)}`, team * p.each]];
  const extra = Math.max(0, team - p.covers);
  return [[`Up to ${people(p.covers)}`, p.base], ...(extra ? [[`${extra} more at ${pounds(p.each)}`, extra * p.each] as [string, number]] : [])];
}

/** The price in one sentence. */
export function inWords(plan: Plan, prices = PRICES): string {
  const p = prices[plan];
  return p.base
    ? `${pounds(p.base)} a ${PERIOD[plan]} for up to ${people(p.covers)}, then ${pounds(p.each)} for each extra person`
    : `${pounds(p.each)} a ${PERIOD[plan]} for each person who clocks in`;
}

/** The price as big letters and the line under them. */
export function headline(plan: Plan = "monthly", prices = PRICES): { figure: string; line: string } {
  const p = prices[plan];
  return p.base ? { figure: pounds(p.base), line: `a ${PERIOD[plan]} for up to ${people(p.covers)}` } : { figure: pounds(p.each), line: `for each person, each ${PERIOD[plan]}` };
}

/** One price for the team, rather than so much a head. */
export const FLAT = PRICES.monthly.base > 0;

/** What the price is called in Stripe. The numbers are in the name, so a new price never gets mixed up with an old one. */
export function lookupKey(plan: Plan, prices = PRICES): string {
  const p = prices[plan];
  return `clockinpro_${plan}_${p.base ? `${p.base}_for_${p.covers}_then_${p.each}` : p.each}`;
}

/** The price the way Stripe wants to hear it. */
export function stripePrice(plan: Plan, prices = PRICES) {
  const p = prices[plan];
  const about = { currency: "gbp", recurring: { interval: PERIOD[plan] } };
  return p.base
    ? { ...about, billing_scheme: "tiered" as const, tiers_mode: "graduated" as const, tiers: [{ up_to: p.covers, flat_amount: p.base, unit_amount: 0 }, { up_to: "inf" as const, unit_amount: p.each }] }
    : { ...about, billing_scheme: "per_unit" as const, unit_amount: p.each };
}
