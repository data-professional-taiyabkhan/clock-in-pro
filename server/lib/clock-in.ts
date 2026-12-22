import { MAX_SHIFT_HOURS, markToCheck } from "@shared/attendance";
import { storage } from "../storage";

/** Metres between two points on the globe. */
export function distanceMetres(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180;
  const a =
    Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 6371e3 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const howFar = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`);

export interface Fix { latitude: number; longitude: number }

export type SiteCheck =
  | { ok: true; site: { id: number; name: string } | null; fix?: Fix }
  | { ok: false; status: number; code: "needs_location" | "off_site"; message: string; reason: string; fix?: Fix; metresAway?: number };

export function readFix(raw: unknown): Fix | undefined {
  const r = raw as { latitude?: unknown; longitude?: unknown } | null | undefined;
  const latitude = r ? Number.parseFloat(String(r.latitude)) : NaN;
  const longitude = r ? Number.parseFloat(String(r.longitude)) : NaN;
  return Number.isFinite(latitude) && Number.isFinite(longitude) ? { latitude, longitude } : undefined;
}

/**
 * Is this person at one of their work sites? Staff with no site assigned can clock in from anywhere.
 * When they are at a site, that site is saved with the clock-in.
 */
export async function checkSite(userId: number, rawFix: unknown): Promise<SiteCheck> {
  const assigned = await storage.getEmployeeLocations(userId);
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
  for (const site of assigned) {
    if (!site.latitude || !site.longitude) continue;
    const d = distanceMetres(fix.latitude, fix.longitude, parseFloat(site.latitude), parseFloat(site.longitude));
    if (d <= (site.radiusMeters || 100)) return { ok: true, site: { id: site.id, name: site.name }, fix };
    if (d < nearest) { nearest = d; nearestName = site.name; }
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
  if (sites.length === 0) return null;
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
