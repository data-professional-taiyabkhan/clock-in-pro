/** Opens and clears away copies of the made-up café (see demo-cafe.ts). Everyone who looks round gets their own. */
import crypto from "crypto";
import { and, desc, eq, inArray, lt } from "drizzle-orm";
import { attendanceRecords, employeeLocations, locations, organizations, shiftTemplates, shifts, users, type User } from "@shared/schema";
import { DEMO } from "@shared/demo";
import { hashPassword } from "../auth";
import { db } from "../db";
import { storage } from "../storage";
import { CAST, DEMO_CAFE, DEMO_DOMAIN, DEMO_SITES, DEMO_STAFF, cafe } from "./demo-cafe";
import { NO_PASSWORD } from "./safe-user";
import { DEFAULT_TZ, addDays, localDateKey } from "./time";

const KEEP_HOURS = 24;
/** Never more than this many at once, so nobody can fill the database with them. The oldest make way. */
const MOST = 200;

export type DemoRole = "manager" | "staff";
const roleOf = (who: string): DemoRole | null => (who === "jane" ? "manager" : who === DEMO_STAFF ? "staff" : null);

/** Everyone has the same PIN. The screen says what it is. */
let pin: Promise<string> | undefined;

/** Writes a fresh café down and says who you can be in it. */
export async function openDemo(now = new Date()): Promise<Record<DemoRole, number>> {
  const tz = DEFAULT_TZ;
  const pinHash = await (pin ??= hashPassword(DEMO.pin));
  const today = localDateKey(now, tz);
  const day = cafe(now, tz);
  return db.transaction(async (tx: typeof db) => {
    const [org] = await tx.insert(organizations).values({
      ...DEMO_CAFE,
      kind: "demo",
      slug: `demo-${crypto.randomBytes(9).toString("base64url").toLowerCase().replace(/[^a-z0-9]/g, "0")}`,
      faceCheck: false, // it would be the visitor's own face
      isActive: true,
      createdAt: now,
    }).returning({ id: organizations.id });
    const organizationId = org.id;
    const people = await tx.insert(users).values(CAST.map((p) => ({
      organizationId,
      email: `${p.firstName}@${DEMO_DOMAIN}`.toLowerCase(),
      firstName: p.firstName,
      lastName: p.lastName,
      // Nobody can sign in with this: the only way in is the button on the demo page
      password: NO_PASSWORD + ":demo",
      role: p.role,
      isActive: true,
      ...(p.role === "employee" ? { pinEnabled: true, pinHash } : {}),
    }))).returning({ id: users.id });
    const id = Object.fromEntries(CAST.map((p, i) => [p.key, people[i].id])) as Record<string, number>;
    await tx.update(organizations).set({ adminId: id.jane }).where(eq(organizations.id, organizationId));
    const sites = await tx.insert(locations).values(DEMO_SITES.map((s) => ({ ...s, organizationId }))).returning({ id: locations.id });

    await tx.insert(employeeLocations).values(CAST.flatMap((p) => p.sites.map((s) => ({ organizationId, userId: id[p.key], locationId: sites[s].id, assignedById: id.jane }))));
    await tx.insert(shiftTemplates).values(CAST.flatMap((p) => p.days.map((dayOfWeek) => ({
      organizationId, userId: id[p.key], dayOfWeek, startTime: p.start, endTime: p.end, locationId: sites[p.sites[0]].id, effectiveFrom: addDays(today, -60),
    }))));
    await tx.insert(shifts).values(day.shifts.map(({ who, ...s }) => ({ ...s, organizationId, userId: id[who], locationId: sites[CAST.find((p) => p.key === who)!.sites[0]].id, createdBy: id.jane })));
    await tx.insert(attendanceRecords).values(day.records.map(({ who, site, ...r }) => ({
      ...r, organizationId, userId: id[who], locationId: sites[site].id, manuallyApprovedBy: r.checkInMethod === "manual" ? id.jane : null,
    })));
    return { manager: id.jane, staff: id[DEMO_STAFF] };
  });
}

/** The other person you can be, in the café you're already in. */
export async function sameDemoAs(user: User, role: DemoRole): Promise<User | undefined> {
  const team = await storage.getAllUsers(user.organizationId!);
  return team.find((u) => roleOf(u.email.split("@")[0]) === role && u.email.endsWith(`@${DEMO_DOMAIN}`));
}

export async function isDemo(organizationId: number | null | undefined): Promise<boolean> {
  return !!organizationId && (await storage.getOrganization(organizationId))?.kind === "demo";
}

export const closeDemo = async (organizationId: number) => {
  if (await isDemo(organizationId)) await storage.deleteOrganizations([organizationId]);
};

/** Clears away yesterday's, and the oldest if there are too many. */
export async function clearDemos(now = new Date()): Promise<number> {
  const demo = eq(organizations.kind, "demo");
  const old = await db.select({ id: organizations.id }).from(organizations).where(and(demo, lt(organizations.createdAt, new Date(now.getTime() - KEEP_HOURS * 3600_000))));
  const extra = await db.select({ id: organizations.id }).from(organizations).where(demo).orderBy(desc(organizations.id)).offset(MOST);
  const ids = Array.from(new Set([...old, ...extra].map((o: { id: number }) => o.id)));
  // Checked again by kind as they go, since this deletes whole workplaces
  const sure = ids.length ? await db.select({ id: organizations.id }).from(organizations).where(and(demo, inArray(organizations.id, ids))) : [];
  await storage.deleteOrganizations(sure.map((o: { id: number }) => o.id));
  return sure.length;
}
