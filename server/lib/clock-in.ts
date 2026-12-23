import type { AttendanceRecord, Location } from "@shared/schema";
import { MAX_SHIFT_HOURS, endBreaks, markToCheck } from "@shared/attendance";
import { storage } from "../storage";
import { isDemo } from "./demo";

/** Metres between two points on the globe. */
export function distanceMetres(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180;
  const a =
    Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 6371e3 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const howFar = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0).replace(/\.0$/, "")} km`);

export interface Fix {
  latitude: number;
  longitude: number;
  /** Metres the phone says it could be out by. */
  accuracy?: number;
}

export type SiteCheck =
  | { ok: true; site: { id: number; name: string } | null; fix?: Fix }
  | { ok: false; status: number; code: "needs_location" | "off_site" | "vague"; message: string; reason: string; fix?: Fix; metresAway?: number };

/** Phones are usually right to within 100 m, even indoors. Past this, it's only guessing from the nearest mast. */
const VAGUE_METRES = 150;

export function readFix(raw: unknown): Fix | undefined {
  const r = raw as { latitude?: unknown; longitude?: unknown; accuracy?: unknown } | null | undefined;
  const latitude = r ? Number.parseFloat(String(r.latitude)) : NaN;
  const longitude = r ? Number.parseFloat(String(r.longitude)) : NaN;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return undefined;
  const accuracy = typeof r?.accuracy === "number" && r.accuracy >= 0 && r.accuracy < 1e6 ? Math.round(r.accuracy) : undefined;
  return { latitude, longitude, ...(accuracy !== undefined && { accuracy }) };
}

/**
 * Is this person at one of their work sites? Staff with no site assigned can clock in from anywhere.
 * When they are at a site, that site is saved with the clock-in.
 */
export async function checkSite(userId: number, rawFix: unknown): Promise<SiteCheck> {
  const assigned = await storage.getEmployeeLocations(userId);
  const check = nearSite(assigned, rawFix);
  // Nobody trying the demo is really standing outside the made-up café
  if (!check.ok && (await isDemo(assigned[0].organizationId))) return { ok: true, site: { id: assigned[0].id, name: assigned[0].name } };
  return check;
}

function nearSite(assigned: Location[], rawFix: unknown): SiteCheck {
  const fix = readFix(rawFix);
  if (assigned.length === 0) return { ok: true, site: null, fix };
  if (!fix) {
    return {
      ok: false, status: 400, code: "needs_location", reason: "Location not shared",
      message: "Your workplace checks that you're on site. Allow location for this page, then try again.",
    };
  }
  let nearest = Infinity;
  let nearestName = assigned[0].name;
  let outBy = Infinity;
  for (const site of assigned) {
    if (!site.latitude || !site.longitude) continue;
    const d = distanceMetres(fix.latitude, fix.longitude, parseFloat(site.latitude), parseFloat(site.longitude));
    if (d <= (site.radiusMeters || 100)) return { ok: true, site: { id: site.id, name: site.name }, fix };
    if (d < nearest) { nearest = d; nearestName = site.name; }
    outBy = Math.min(outBy, d - (site.radiusMeters || 100));
  }
  // They may well be there: the phone just can't tell. On iPhones it's nearly always "Precise Location" being off.
  if (fix.accuracy !== undefined && fix.accuracy > VAGUE_METRES && outBy < fix.accuracy) {
    return {
      ok: false, status: 403, code: "vague", fix, metresAway: Math.round(nearest),
      reason: `Phone only sure to within ${howFar(fix.accuracy)}`,
      message: `Your phone only knows where you are to within ${howFar(fix.accuracy)}. Turn on precise location for your browser, or stand by a window or a door, then try again.`,
    };
  }
  const known = Number.isFinite(nearest);
  return {
    ok: false, status: 403, code: "off_site", fix,
    metresAway: known ? Math.round(nearest) : undefined,
    reason: known ? `${howFar(nearest)} from ${nearestName}` : `Not at ${nearestName}`,
    message: known ? `You're ${howFar(nearest)} from ${nearestName}. Clock in once you're there.` : `Clock in once you're at ${nearestName}.`,
  };
}

/** How far past the boundary someone can be when they clock out before it's worth mentioning: they may be on their way out. */
const LEAVING_METRES = 200;

/** Where someone was when they clocked out, if that's worth a note for their manager. */
export async function whereabouts(userId: number, rawFix: unknown): Promise<string | null> {
  const sites = (await storage.getEmployeeLocations(userId)).filter((s) => s.latitude && s.longitude);
  if (sites.length === 0 || (await isDemo(sites[0].organizationId))) return null;
  const fix = readFix(rawFix);
  if (!fix) return "Their phone didn't share where it was at clock-out.";
  const [nearest] = sites
    .map((s) => ({ name: s.name, past: distanceMetres(fix.latitude, fix.longitude, parseFloat(s.latitude!), parseFloat(s.longitude!)) - (s.radiusMeters || 100) }))
    .sort((a, b) => a.past - b.past);
  return nearest.past > LEAVING_METRES ? markToCheck(`Clocked out ${howFar(nearest.past)} away from ${nearest.name}.`) : null;
}

/** The open clock-in, if there is one from within the last 14 hours. Older ones are forgotten clock-outs. */
export async function getOpenClockIn(userId: number) {
  const open = await storage.getActiveAttendanceRecord(userId);
  if (!open) return undefined;
  return Date.now() - new Date(open.clockInTime).getTime() < MAX_SHIFT_HOURS * 60 * 60 * 1000 ? open : undefined;
}

/** The same check that clocks someone in brings them back from a break. */
export const backFromBreak = (open: AttendanceRecord) => storage.updateAttendanceRecord(open.id, { breaks: endBreaks(open.breaks, new Date()) });
