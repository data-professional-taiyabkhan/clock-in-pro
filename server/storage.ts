import {
  users,
  attendanceRecords,
  locations,
  employeeInvitations,
  employeeLocations,
  organizations,
  attendanceVerificationLogs,
  billingCustomers,
  subscriptions,
  webhookEvents,
  employeeConsents,
  passwordResetTokens,
  shiftTemplates,
  shifts,
  type ShiftTemplate,
  type InsertShiftTemplate,
  type Shift,
  type InsertShift,
  type User,
  type InsertUser,
  type AttendanceRecord,
  type InsertAttendanceRecord,
  type Location,
  type InsertLocation,
  type EmployeeInvitation,
  type InsertInvitation,
  type EmployeeLocation,
  type InsertEmployeeLocation,
  type Organization,
  type InsertOrganization,
  type AttendanceVerificationLog,
  type InsertAttendanceVerificationLog,
  type BillingCustomer,
  type InsertBillingCustomer,
  type Subscription,
  type InsertSubscription,
  type WebhookEvent,
  type InsertWebhookEvent,
  type EmployeeConsent,
  type InsertEmployeeConsent,
} from "@shared/schema";
import type { FaceTemplate } from "./lib/face/types";
import { db } from "./db";
import { eq, desc, and, getTableColumns, sql, isNull, lt, gte, lte, inArray } from "drizzle-orm";

const { logoUrl: _logoUrl, wallpaperUrl: _wallpaperUrl, ...lightColumns } = getTableColumns(organizations);
const imageAddress = (column: typeof organizations.logoUrl | typeof organizations.wallpaperUrl, kind: "logo" | "wallpaper") =>
  sql<string | null>`case when ${column} is null then null else '/api/org/' || ${organizations.slug} || ${`/${kind}?v=`}::text || floor(extract(epoch from ${organizations.updatedAt}))::bigint end`;
const orgColumns = { ...lightColumns, logoUrl: imageAddress(organizations.logoUrl, "logo"), wallpaperUrl: imageAddress(organizations.wallpaperUrl, "wallpaper") };

export interface IStorage {
  // Organization operations
  createOrganization(org: InsertOrganization): Promise<Organization>;
  getOrganization(id: number): Promise<Organization | undefined>;
  getOrganizationBySlug(slug: string): Promise<Organization | undefined>;
  getAllOrganizations(): Promise<Organization[]>;
  updateOrganization(id: number, updates: Partial<Organization>): Promise<Organization>;
  deleteOrganization(id: number): Promise<void>;
  getOrganizationImage(slug: string, kind: "logo" | "wallpaper"): Promise<string | null>;

  // User operations
  getUser(id: number): Promise<User | undefined>;
  getUserById(id: number): Promise<User | undefined>;
  getUserByEmail(email: string, organizationId?: number): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  updateUserDetails(userId: number, details: Partial<Pick<User, "firstName" | "lastName" | "email">>): Promise<User>;
  updateUserFaceEmbedding(userId: number, faceImageUrl: string | null | undefined, faceEmbedding: FaceTemplate): Promise<User>;
  updateUserPassword(userId: number, hashedPassword: string): Promise<User>;
  updateUserPin(userId: number, pinHash: string): Promise<User>;
  markPinUsed(userId: number): Promise<void>;
  disableUserPin(userId: number): Promise<User>;
  clearUserFaceData(userId: number): Promise<User>;
  clearFacesForOrganization(organizationId: number): Promise<void>;
  getAllEmployees(organizationId?: number): Promise<User[]>;
  getAllUsers(organizationId?: number): Promise<User[]>;
  deleteUser(id: number): Promise<void>;
  deactivateUser(id: number): Promise<User>;
  reactivateUser(id: number): Promise<User>;
  deleteUserCascade(id: number): Promise<void>;
  migrateManagersToEmployees(): Promise<number>;
  getActiveEmployeeCount(organizationId: number): Promise<number>;
  getOrganizationAdmins(organizationId: number): Promise<User[]>;

  // Attendance operations
  createAttendanceRecord(record: InsertAttendanceRecord): Promise<AttendanceRecord>;
  updateAttendanceRecord(id: number, updates: Partial<AttendanceRecord>): Promise<AttendanceRecord>;
  getUserAttendanceRecords(userId: number, limit?: number): Promise<AttendanceRecord[]>;
  getAttendanceRecord(id: number): Promise<AttendanceRecord | undefined>;
  deleteAttendanceRecord(id: number): Promise<void>;
  getActiveAttendanceRecord(userId: number): Promise<AttendanceRecord | undefined>;
  getOpenAttendanceRecords(olderThan: Date): Promise<AttendanceRecord[]>;

  // Location operations
  createLocation(location: InsertLocation): Promise<Location>;
  getActiveLocations(organizationId?: number): Promise<Location[]>;
  updateLocation(id: number, updates: Partial<Location>): Promise<Location>;
  deleteLocation(id: number): Promise<void>;

  // Who works where
  getEmployeeLocations(userId: number): Promise<Location[]>;
  getEmployeeLocationPairs(organizationId: number): Promise<{ userId: number; locationId: number }[]>;
  setEmployeeLocations(organizationId: number, userId: number, locationIds: number[], byUserId: number): Promise<void>;
  setLocationStaff(organizationId: number, locationId: number, userIds: number[], byUserId: number): Promise<void>;

  // Audit logging operations
  createVerificationLog(log: InsertAttendanceVerificationLog): Promise<AttendanceVerificationLog>;
  getUserVerificationLogs(userId: number, organizationId: number, limit?: number): Promise<AttendanceVerificationLog[]>;
  getOrganizationVerificationLogs(organizationId: number, limit?: number): Promise<AttendanceVerificationLog[]>;

  // Billing operations
  getBillingCustomer(organisationId: number): Promise<BillingCustomer | undefined>;
  getBillingCustomerByStripeId(stripeCustomerId: string): Promise<BillingCustomer | undefined>;
  createBillingCustomer(customer: InsertBillingCustomer): Promise<BillingCustomer>;
  getSubscription(organisationId: number): Promise<Subscription | undefined>;
  getSubscriptionByStripeId(stripeSubscriptionId: string): Promise<Subscription | undefined>;
  createSubscription(sub: InsertSubscription): Promise<Subscription>;
  updateSubscription(stripeSubscriptionId: string, updates: Partial<Subscription>): Promise<Subscription>;
  getWebhookEvent(stripeEventId: string): Promise<WebhookEvent | undefined>;
  createWebhookEvent(event: InsertWebhookEvent): Promise<WebhookEvent>;

  // Scheduling operations
  getShiftTemplatesForOrg(organizationId: number): Promise<ShiftTemplate[]>;
  getShiftTemplatesForUser(userId: number): Promise<ShiftTemplate[]>;
  getShiftsForOrg(organizationId: number, from: string, to: string): Promise<Shift[]>;
  getShiftsForUser(userId: number, from: string, to: string): Promise<Shift[]>;
  upsertShift(shift: InsertShift): Promise<Shift>;
  getShift(id: number): Promise<Shift | undefined>;
  deleteShift(id: number): Promise<void>;
  getAttendanceForOrgRange(organizationId: number, from: string, to: string): Promise<AttendanceRecord[]>;
  getAttendanceForUserRange(userId: number, from: string, to: string): Promise<AttendanceRecord[]>;

  // Consent operations
  createConsent(consent: InsertEmployeeConsent): Promise<EmployeeConsent>;
  getUserConsents(userId: number, organisationId: number): Promise<EmployeeConsent[]>;
  revokeConsent(userId: number, consentType: string): Promise<void>;

}

export class DatabaseStorage implements IStorage {

  constructor() {
    // Session store is managed in auth.ts via connect-pg-simple
  }

  // ─── Organization ───────────────────────────
  // Logos and photos are stored as text and can be megabytes, and an organisation is read on nearly every request.
  // So everywhere except getOrganizationImage, those two fields hold a short address instead of the picture.
  async createOrganization(org: InsertOrganization): Promise<Organization> {
    const [organization] = await db.insert(organizations).values(org).returning(orgColumns);
    return organization;
  }

  async getOrganization(id: number): Promise<Organization | undefined> {
    const [org] = await db.select(orgColumns).from(organizations).where(eq(organizations.id, id));
    return org || undefined;
  }

  async getOrganizationBySlug(slug: string): Promise<Organization | undefined> {
    const [org] = await db.select(orgColumns).from(organizations).where(eq(organizations.slug, slug));
    return org || undefined;
  }

  async getOrganizationImage(slug: string, kind: "logo" | "wallpaper"): Promise<string | null> {
    const [row] = await db
      .select({ image: kind === "logo" ? organizations.logoUrl : organizations.wallpaperUrl })
      .from(organizations)
      .where(eq(organizations.slug, slug));
    return row?.image ?? null;
  }

  async getAllOrganizations(): Promise<Organization[]> {
    return db.select(orgColumns).from(organizations).orderBy(desc(organizations.createdAt));
  }

  async updateOrganization(id: number, updates: Partial<Organization>): Promise<Organization> {
    const updateData = {
      ...updates,
      updatedAt: new Date()
    };

    const [org] = await db
      .update(organizations)
      .set(updateData)
      .where(eq(organizations.id, id))
      .returning(orgColumns);
    return org;
  }

  async deleteOrganization(id: number): Promise<void> {
    const organizationUsers = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.organizationId, id));

    const userIds = organizationUsers.map((u: { id: number }) => u.id);

    for (const userId of userIds) {
      await db.delete(attendanceRecords).where(eq(attendanceRecords.userId, userId));
      await db.delete(attendanceRecords).where(eq(attendanceRecords.manuallyApprovedBy, userId));
      await db.delete(employeeLocations).where(eq(employeeLocations.userId, userId));
      await db.delete(employeeLocations).where(eq(employeeLocations.assignedById, userId));
      await db.delete(employeeInvitations).where(eq(employeeInvitations.invitedBy, userId));
      await db.delete(employeeConsents).where(eq(employeeConsents.userId, userId));
    }

    await db.delete(attendanceRecords).where(eq(attendanceRecords.organizationId, id));
    await db.delete(attendanceVerificationLogs).where(eq(attendanceVerificationLogs.organizationId, id));
    await db.delete(employeeLocations).where(eq(employeeLocations.organizationId, id));
    await db.delete(employeeInvitations).where(eq(employeeInvitations.organizationId, id));
    await db.delete(locations).where(eq(locations.organizationId, id));
    await db.delete(subscriptions).where(eq(subscriptions.organisationId, id));
    await db.delete(billingCustomers).where(eq(billingCustomers.organisationId, id));
    await db.delete(employeeConsents).where(eq(employeeConsents.organisationId, id));
    await db.delete(users).where(eq(users.organizationId, id));
    await db.delete(organizations).where(eq(organizations.id, id));
  }

  // ─── Users ──────────────────────────────────
  async getUser(id: number): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user || undefined;
  }

  async getUserByEmail(email: string, organizationId?: number): Promise<User | undefined> {
    // Case-insensitive: "Jane@Company.com" and "jane@company.com" are the same person
    const normalized = String(email ?? "").trim().toLowerCase();
    const conditions = [sql`lower(${users.email}) = ${normalized}`];
    if (organizationId !== undefined) {
      conditions.push(eq(users.organizationId, organizationId));
    }
    const [user] = await db.select().from(users).where(and(...conditions));
    return user || undefined;
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const [user] = await db
      .insert(users)
      .values(insertUser)
      .returning();
    return user;
  }

  async updateUserDetails(userId: number, details: Partial<Pick<User, "firstName" | "lastName" | "email">>): Promise<User> {
    const [user] = await db.update(users).set({ ...details, updatedAt: new Date() }).where(eq(users.id, userId)).returning();
    return user;
  }

  async updateUserFaceEmbedding(userId: number, faceImageUrl: string | null | undefined, faceEmbedding: FaceTemplate): Promise<User> {
    const updateData: Record<string, unknown> = {
      faceEmbedding,
    };

    if (typeof faceImageUrl !== "undefined") {
      updateData.faceImageUrl = faceImageUrl;
    }

    const [user] = await db
      .update(users)
      .set(updateData)
      .where(eq(users.id, userId))
      .returning();
    return user;
  }

  async updateUserPassword(userId: number, hashedPassword: string): Promise<User> {
    const [user] = await db
      .update(users)
      .set({ password: hashedPassword })
      .where(eq(users.id, userId))
      .returning();
    return user;
  }

  async updateUserPin(userId: number, pinHash: string): Promise<User> {
    const [user] = await db
      .update(users)
      .set({
        pinHash,
        pinEnabled: true,
        updatedAt: new Date()
      })
      .where(eq(users.id, userId))
      .returning();
    return user;
  }

  async markPinUsed(userId: number): Promise<void> {
    await db.update(users).set({ lastPinUsed: new Date() }).where(eq(users.id, userId));
  }

  async disableUserPin(userId: number): Promise<User> {
    const [user] = await db
      .update(users)
      .set({
        pinHash: null,
        pinEnabled: false,
        updatedAt: new Date()
      })
      .where(eq(users.id, userId))
      .returning();
    return user;
  }

  async clearUserFaceData(userId: number): Promise<User> {
    const [user] = await db
      .update(users)
      .set({
        faceImageUrl: null,
        faceEmbedding: null,
        updatedAt: new Date()
      })
      .where(eq(users.id, userId))
      .returning();
    return user;
  }

  async clearFacesForOrganization(organizationId: number): Promise<void> {
    await db.update(users).set({ faceImageUrl: null, faceEmbedding: null, updatedAt: new Date() }).where(eq(users.organizationId, organizationId));
    await db
      .update(employeeConsents)
      .set({ revokedAt: new Date() })
      .where(and(eq(employeeConsents.organisationId, organizationId), eq(employeeConsents.consentType, "face_biometric"), isNull(employeeConsents.revokedAt)));
  }

  async getAllEmployees(organizationId?: number): Promise<User[]> {
    const conditions = [eq(users.role, "employee")];
    if (organizationId !== undefined) {
      conditions.push(eq(users.organizationId, organizationId));
    }
    return await db
      .select()
      .from(users)
      .where(and(...conditions))
      .orderBy(desc(users.createdAt));
  }

  async getUserById(id: number): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user || undefined;
  }

  async getAllUsers(organizationId?: number): Promise<User[]> {
    if (organizationId !== undefined) {
      return await db
        .select()
        .from(users)
        .where(eq(users.organizationId, organizationId))
        .orderBy(desc(users.createdAt));
    }
    return await db
      .select()
      .from(users)
      .orderBy(desc(users.createdAt));
  }

  async deleteUser(id: number): Promise<void> {
    await db.delete(users).where(eq(users.id, id));
  }

  /** Soft-remove: blocks sign-in, frees the billed seat and wipes biometric/PIN data. History is kept. */
  async deactivateUser(id: number): Promise<User> {
    const [user] = await db
      .update(users)
      .set({ isActive: false, faceEmbedding: null, faceImageUrl: null, pinHash: null, pinEnabled: false, updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning();
    await this.revokeConsent(id, "face_biometric");
    return user;
  }

  async reactivateUser(id: number): Promise<User> {
    const [user] = await db.update(users).set({ isActive: true, updatedAt: new Date() }).where(eq(users.id, id)).returning();
    return user;
  }

  /** Hard delete: removes every row that references the user, then the user. Irreversible. */
  async deleteUserCascade(id: number): Promise<void> {
    await db.transaction(async (tx: any) => {
      await tx.delete(employeeLocations).where(eq(employeeLocations.userId, id));
      await tx.delete(employeeConsents).where(eq(employeeConsents.userId, id));
      await tx.delete(attendanceVerificationLogs).where(eq(attendanceVerificationLogs.userId, id));
      await tx.delete(passwordResetTokens).where(eq(passwordResetTokens.userId, id));
      await tx.delete(shiftTemplates).where(eq(shiftTemplates.userId, id));
      await tx.delete(shifts).where(eq(shifts.userId, id));
      await tx.update(shifts).set({ createdBy: null }).where(eq(shifts.createdBy, id));
      await tx.delete(attendanceRecords).where(eq(attendanceRecords.userId, id));
      await tx.update(attendanceRecords).set({ manuallyApprovedBy: null }).where(eq(attendanceRecords.manuallyApprovedBy, id));
      await tx.update(employeeInvitations).set({ invitedBy: null }).where(eq(employeeInvitations.invitedBy, id));
      await tx.update(employeeLocations).set({ assignedById: sql`${employeeLocations.userId}` }).where(eq(employeeLocations.assignedById, id));
      await tx.delete(users).where(eq(users.id, id));
    });
  }

  /** One-off data fix: the manager role was removed; former managers become employees. */
  async migrateManagersToEmployees(): Promise<number> {
    const rows = await db.update(users).set({ role: "employee", updatedAt: new Date() }).where(eq(users.role, "manager")).returning({ id: users.id });
    return rows.length;
  }

  async getActiveEmployeeCount(organizationId: number): Promise<number> {
    const result = await db
      .select({ count: sql<number>`COUNT(*)` })
      .from(users)
      .where(and(
        eq(users.organizationId, organizationId),
        eq(users.role, "employee"),
        eq(users.isActive, true)
      ));
    return Number(result[0].count);
  }

  async getOrganizationAdmins(organizationId: number): Promise<User[]> {
    return db
      .select()
      .from(users)
      .where(and(eq(users.organizationId, organizationId), eq(users.role, "admin"), eq(users.isActive, true)));
  }

  // ─── Attendance ─────────────────────────────
  async createAttendanceRecord(record: InsertAttendanceRecord): Promise<AttendanceRecord> {
    const [attendanceRecord] = await db
      .insert(attendanceRecords)
      .values(record)
      .returning();
    return attendanceRecord;
  }

  async updateAttendanceRecord(id: number, updates: Partial<AttendanceRecord>): Promise<AttendanceRecord> {
    const [attendanceRecord] = await db
      .update(attendanceRecords)
      .set(updates)
      .where(eq(attendanceRecords.id, id))
      .returning();
    return attendanceRecord;
  }

  async getUserAttendanceRecords(userId: number, limit: number = 10): Promise<AttendanceRecord[]> {
    return await db
      .select()
      .from(attendanceRecords)
      .where(eq(attendanceRecords.userId, userId))
      .orderBy(desc(attendanceRecords.createdAt))
      .limit(limit);
  }

  async getAttendanceRecord(id: number): Promise<AttendanceRecord | undefined> {
    const [record] = await db.select().from(attendanceRecords).where(eq(attendanceRecords.id, id));
    return record || undefined;
  }

  async deleteAttendanceRecord(id: number): Promise<void> {
    await db.delete(attendanceRecords).where(eq(attendanceRecords.id, id));
  }

  async getActiveAttendanceRecord(userId: number): Promise<AttendanceRecord | undefined> {
    const [record] = await db
      .select()
      .from(attendanceRecords)
      .where(and(eq(attendanceRecords.userId, userId), isNull(attendanceRecords.clockOutTime)))
      .orderBy(desc(attendanceRecords.clockInTime))
      .limit(1);
    return record || undefined;
  }

  async getOpenAttendanceRecords(olderThan: Date): Promise<AttendanceRecord[]> {
    return await db
      .select()
      .from(attendanceRecords)
      .where(and(isNull(attendanceRecords.clockOutTime), lt(attendanceRecords.clockInTime, olderThan)));
  }

  // ─── Locations ──────────────────────────────
  async createLocation(location: InsertLocation): Promise<Location> {
    const locationData = {
      ...location,
      latitude: location.latitude?.toString(),
      longitude: location.longitude?.toString()
    };

    const [newLocation] = await db
      .insert(locations)
      .values([locationData])
      .returning();
    return newLocation;
  }

  async getActiveLocations(organizationId?: number): Promise<Location[]> {
    const conditions = [eq(locations.isActive, true)];
    if (organizationId !== undefined) {
      conditions.push(eq(locations.organizationId, organizationId));
    }
    return await db
      .select()
      .from(locations)
      .where(and(...conditions))
      .orderBy(desc(locations.createdAt));
  }

  async updateLocation(id: number, updates: Partial<Location>): Promise<Location> {
    const [location] = await db
      .update(locations)
      .set(updates)
      .where(eq(locations.id, id))
      .returning();
    return location;
  }

  async deleteLocation(id: number): Promise<void> {
    await db.transaction(async (tx: any) => {
      await tx.delete(employeeLocations).where(eq(employeeLocations.locationId, id));
      await tx.update(attendanceRecords).set({ locationId: null }).where(eq(attendanceRecords.locationId, id));
      await tx.update(shiftTemplates).set({ locationId: null }).where(eq(shiftTemplates.locationId, id));
      await tx.update(shifts).set({ locationId: null }).where(eq(shifts.locationId, id));
      await tx.delete(locations).where(eq(locations.id, id));
    });
  }

  // ─── Who works where ────────────────────────
  async getEmployeeLocationPairs(organizationId: number): Promise<{ userId: number; locationId: number }[]> {
    return db
      .select({ userId: employeeLocations.userId, locationId: employeeLocations.locationId })
      .from(employeeLocations)
      .innerJoin(users, eq(employeeLocations.userId, users.id))
      .innerJoin(locations, eq(employeeLocations.locationId, locations.id))
      .where(and(eq(users.organizationId, organizationId), eq(locations.organizationId, organizationId), eq(locations.isActive, true)));
  }

  /** Replace one person's sites. Sites of other organisations are ignored. */
  async setEmployeeLocations(organizationId: number, userId: number, locationIds: number[], byUserId: number): Promise<void> {
    await db.transaction(async (tx: any) => {
      const own: { id: number }[] = await tx.select({ id: locations.id }).from(locations).where(eq(locations.organizationId, organizationId));
      const keep = Array.from(new Set(locationIds)).filter((id) => own.some((o) => o.id === id));
      await tx.delete(employeeLocations).where(eq(employeeLocations.userId, userId));
      if (keep.length) await tx.insert(employeeLocations).values(keep.map((locationId) => ({ organizationId, userId, locationId, assignedById: byUserId })));
    });
  }

  /** Replace everyone who works at one site. People from other organisations are ignored. */
  async setLocationStaff(organizationId: number, locationId: number, userIds: number[], byUserId: number): Promise<void> {
    await db.transaction(async (tx: any) => {
      const own: { id: number }[] = await tx.select({ id: users.id }).from(users).where(eq(users.organizationId, organizationId));
      const keep = Array.from(new Set(userIds)).filter((id) => own.some((o) => o.id === id));
      await tx.delete(employeeLocations).where(eq(employeeLocations.locationId, locationId));
      if (keep.length) await tx.insert(employeeLocations).values(keep.map((userId) => ({ organizationId, userId, locationId, assignedById: byUserId })));
    });
  }

  async getEmployeeLocations(userId: number): Promise<Location[]> {
    const result = await db
      .select({
        id: locations.id,
        name: locations.name,
        postcode: locations.postcode,
        address: locations.address,
        latitude: locations.latitude,
        longitude: locations.longitude,
        radiusMeters: locations.radiusMeters,
        isActive: locations.isActive,
        createdAt: locations.createdAt,
      })
      .from(employeeLocations)
      .innerJoin(locations, eq(employeeLocations.locationId, locations.id))
      .where(and(
        eq(employeeLocations.userId, userId),
        eq(locations.isActive, true)
      ));

    return result;
  }

  // ─── Verification Logs ──────────────────────
  async createVerificationLog(log: InsertAttendanceVerificationLog): Promise<AttendanceVerificationLog> {
    const [verificationLog] = await db
      .insert(attendanceVerificationLogs)
      .values(log)
      .returning();
    return verificationLog;
  }

  async getUserVerificationLogs(userId: number, organizationId: number, limit: number = 50): Promise<AttendanceVerificationLog[]> {
    const logs = await db
      .select()
      .from(attendanceVerificationLogs)
      .where(and(
        eq(attendanceVerificationLogs.userId, userId),
        eq(attendanceVerificationLogs.organizationId, organizationId)
      ))
      .orderBy(desc(attendanceVerificationLogs.attemptTime))
      .limit(limit);
    return logs;
  }

  async getOrganizationVerificationLogs(organizationId: number, limit: number = 100): Promise<AttendanceVerificationLog[]> {
    const logs = await db
      .select()
      .from(attendanceVerificationLogs)
      .where(eq(attendanceVerificationLogs.organizationId, organizationId))
      .orderBy(desc(attendanceVerificationLogs.attemptTime))
      .limit(limit);
    return logs;
  }

  // ─── Billing ────────────────────────────────
  async getBillingCustomer(organisationId: number): Promise<BillingCustomer | undefined> {
    const [customer] = await db
      .select()
      .from(billingCustomers)
      .where(eq(billingCustomers.organisationId, organisationId));
    return customer || undefined;
  }

  async getBillingCustomerByStripeId(stripeCustomerId: string): Promise<BillingCustomer | undefined> {
    const [customer] = await db
      .select()
      .from(billingCustomers)
      .where(eq(billingCustomers.stripeCustomerId, stripeCustomerId));
    return customer || undefined;
  }

  async createBillingCustomer(customer: InsertBillingCustomer): Promise<BillingCustomer> {
    const [billingCustomer] = await db
      .insert(billingCustomers)
      .values(customer)
      .returning();
    return billingCustomer;
  }

  async getSubscription(organisationId: number): Promise<Subscription | undefined> {
    const [sub] = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.organisationId, organisationId))
      .orderBy(desc(subscriptions.createdAt))
      .limit(1);
    return sub || undefined;
  }

  async getSubscriptionByStripeId(stripeSubscriptionId: string): Promise<Subscription | undefined> {
    const [sub] = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.stripeSubscriptionId, stripeSubscriptionId));
    return sub || undefined;
  }

  async createSubscription(sub: InsertSubscription): Promise<Subscription> {
    const [subscription] = await db
      .insert(subscriptions)
      .values(sub)
      .returning();
    return subscription;
  }

  async updateSubscription(stripeSubscriptionId: string, updates: Partial<Subscription>): Promise<Subscription> {
    const [subscription] = await db
      .update(subscriptions)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(subscriptions.stripeSubscriptionId, stripeSubscriptionId))
      .returning();
    return subscription;
  }

  async getWebhookEvent(stripeEventId: string): Promise<WebhookEvent | undefined> {
    const [event] = await db
      .select()
      .from(webhookEvents)
      .where(eq(webhookEvents.stripeEventId, stripeEventId));
    return event || undefined;
  }

  async createWebhookEvent(event: InsertWebhookEvent): Promise<WebhookEvent> {
    const [webhookEvent] = await db
      .insert(webhookEvents)
      .values(event)
      .returning();
    return webhookEvent;
  }

  // ─── Scheduling ────────────────────────────
  async getShiftTemplatesForOrg(organizationId: number): Promise<ShiftTemplate[]> {
    return db.select().from(shiftTemplates).where(eq(shiftTemplates.organizationId, organizationId));
  }

  async getShiftTemplatesForUser(userId: number): Promise<ShiftTemplate[]> {
    return db.select().from(shiftTemplates).where(eq(shiftTemplates.userId, userId));
  }

  async getShiftsForOrg(organizationId: number, from: string, to: string): Promise<Shift[]> {
    return db
      .select()
      .from(shifts)
      .where(and(eq(shifts.organizationId, organizationId), gte(shifts.date, from), lte(shifts.date, to)))
      .orderBy(shifts.date);
  }

  async getShiftsForUser(userId: number, from: string, to: string): Promise<Shift[]> {
    return db
      .select()
      .from(shifts)
      .where(and(eq(shifts.userId, userId), gte(shifts.date, from), lte(shifts.date, to)))
      .orderBy(shifts.date);
  }

  async upsertShift(shift: InsertShift): Promise<Shift> {
    const [row] = await db
      .insert(shifts)
      .values(shift)
      .onConflictDoUpdate({
        target: [shifts.userId, shifts.date],
        set: {
          startTime: shift.startTime,
          endTime: shift.endTime,
          locationId: shift.locationId ?? null,
          status: shift.status ?? "scheduled",
          notes: shift.notes ?? null,
          createdBy: shift.createdBy ?? null,
          updatedAt: new Date(),
        },
      })
      .returning();
    return row;
  }

  async getShift(id: number): Promise<Shift | undefined> {
    const [row] = await db.select().from(shifts).where(eq(shifts.id, id));
    return row || undefined;
  }

  async deleteShift(id: number): Promise<void> {
    await db.delete(shifts).where(eq(shifts.id, id));
  }

  async getAttendanceForOrgRange(organizationId: number, from: string, to: string): Promise<AttendanceRecord[]> {
    return db
      .select()
      .from(attendanceRecords)
      .where(and(eq(attendanceRecords.organizationId, organizationId), gte(attendanceRecords.date, from), lte(attendanceRecords.date, to)))
      .orderBy(attendanceRecords.clockInTime);
  }

  async getAttendanceForUserRange(userId: number, from: string, to: string): Promise<AttendanceRecord[]> {
    return db
      .select()
      .from(attendanceRecords)
      .where(and(eq(attendanceRecords.userId, userId), gte(attendanceRecords.date, from), lte(attendanceRecords.date, to)))
      .orderBy(attendanceRecords.clockInTime);
  }

  // ─── Consents ───────────────────────────────
  async createConsent(consent: InsertEmployeeConsent): Promise<EmployeeConsent> {
    const [newConsent] = await db
      .insert(employeeConsents)
      .values(consent)
      .returning();
    return newConsent;
  }

  async getUserConsents(userId: number, organisationId: number): Promise<EmployeeConsent[]> {
    return await db
      .select()
      .from(employeeConsents)
      .where(and(
        eq(employeeConsents.userId, userId),
        eq(employeeConsents.organisationId, organisationId)
      ))
      .orderBy(desc(employeeConsents.consentedAt));
  }

  async revokeConsent(userId: number, consentType: string): Promise<void> {
    await db
      .update(employeeConsents)
      .set({ revokedAt: new Date() })
      .where(and(
        eq(employeeConsents.userId, userId),
        eq(employeeConsents.consentType, consentType),
        sql`${employeeConsents.revokedAt} IS NULL`
      ));
  }
}

export const storage = new DatabaseStorage();