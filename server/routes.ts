import type { Express } from "express";
import { createServer, type Server } from "http";
import { requireAuth, requireAdmin, hashPassword, comparePasswords } from "./auth";
import { storage } from "./storage";
import { insertAttendanceRecordSchema, insertLocationSchema, loginSchema, registerSchema, insertOrganizationSchema, setupPinSchema, verifyPinSchema, signupSchema, organizationBrandingSchema, organizationSettingsSchema, verifyEmailCodeSchema, resendEmailCodeSchema, users, employeeInvitations, locations, employeeLocations } from "@shared/schema";
import type { User, Organization } from "@shared/schema";
import { z } from "zod";
import { desc, eq, and } from "drizzle-orm";
import { db } from "./db";
import crypto from "crypto";
import { format, differenceInMinutes, differenceInSeconds, startOfWeek, endOfWeek, startOfMonth, endOfMonth, subMonths } from "date-fns";
import { AuditLogger } from "./lib/audit-logger";
import { RateLimiter, createRateLimitMiddleware, createAuthRateLimitMiddleware, recordAuthFailure } from "./lib/rate-limiter";
import { DeviceFingerprinting } from "./lib/device-fingerprinting";
import { AnomalyDetection } from "./lib/anomaly-detection";
import { sendInvitationEmail, sendSignupCodeEmail, sendLoginCodeEmail, sendEmployeeWelcomeEmail, type SendResult } from "./lib/email";
import {
  CODE_TTL_MINUTES,
  RESEND_COOLDOWN_SECONDS,
  countRecentCodes,
  createEmailCode,
  logCodeForDevelopment,
  maskEmail,
  rotateEmailCode,
  verifyEmailCode,
} from "./lib/email-codes";

// Face recognition & image storage (local implementations)
import { uploadFaceImage, getSignedFaceImageUrl, downloadFaceImageAsBase64 } from "./lib/face-image-storage";
import { analyzeFaceQuality } from "./lib/face-recognition";
import { syncBillingQuantity } from "./jobs/sync-billing-quantity";
import { TRIAL_DAYS, createCheckoutSession } from "./lib/billing";
import { todayKeyForOrg, DEFAULT_TZ } from "./lib/time";
import { annotateRecords } from "./lib/scheduling";
import {
  DESCRIPTOR_LENGTH,
  euclideanDistance,
  getFaceMatchThreshold,
  isFaceDescriptor,
  parseRegistrationPayload,
} from "./lib/face-descriptor";

const UK_POSTCODE_REGEX = /^[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}$/i;

/** Public, non-sensitive organisation fields (safe for the unauthenticated login page). */
function publicOrg(org: Organization) {
  return {
    id: org.id,
    name: org.name,
    slug: org.slug,
    logoUrl: org.logoUrl ?? null,
    brandColor: org.brandColor ?? null,
    wallpaperUrl: org.wallpaperUrl ?? null,
    wallpaperPreset: org.wallpaperPreset ?? null,
    welcomeTitle: org.welcomeTitle ?? null,
    welcomeMessage: org.welcomeMessage ?? null,
  };
}

/** Readable one-time password: 12 chars, no ambiguous characters. */
function generateTempPassword(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  const bytes = crypto.randomBytes(12);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

function toSafeUser(user: User) {
  const { password: _password, faceEmbedding: _faceEmbedding, pinHash: _pinHash, ...rest } = user;
  const hasEmbedding = Array.isArray(user.faceEmbedding)
    ? user.faceEmbedding.length > 0
    : Boolean(user.faceEmbedding);

  return {
    ...rest,
    faceRegistered: hasEmbedding,
  };
}

/** Signup details held in email_codes.payload until the emailed code is confirmed. */
type PendingSignup = {
  orgName: string;
  slug: string;
  email: string;
  firstName: string;
  lastName: string;
  passwordHash: string;
  plan: "monthly" | "annual";
};

/** True when the email went out. Locally, without a Resend key, codes are printed to the server console instead. */
function emailWentOut(result: SendResult): boolean {
  if (result.ok) return true;
  return Boolean(result.skipped) && process.env.NODE_ENV !== "production";
}

/** Seconds until this IP may try to sign in again, or null. Only failed attempts count towards the block. */
function signInRetryAfter(ip: string | undefined): number | null {
  const status = RateLimiter.getStatus("signIn", undefined, ip);
  if (status?.blockUntil && Date.now() < status.blockUntil) {
    return Math.ceil((status.blockUntil - Date.now()) / 1000);
  }
  return null;
}

// NOTE: Python helpers removed — face recognition uses face-api.js descriptors

// Simple distance calculation for location verification
function calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371e3; // Earth's radius in meters
  const φ1 = lat1 * Math.PI / 180;
  const φ2 = lat2 * Math.PI / 180;
  const Δφ = (lat2 - lat1) * Math.PI / 180;
  const Δλ = (lon2 - lon1) * Math.PI / 180;

  const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
    Math.cos(φ1) * Math.cos(φ2) *
    Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c; // Distance in meters
}

type GeoFix = { latitude?: unknown; longitude?: unknown } | null | undefined;

/**
 * Geofence for staff assigned to work sites; staff with no sites can clock in anywhere.
 * Returns null when the fix is inside one of their sites, otherwise the error to send back.
 */
async function checkGeofence(
  userId: number,
  fix: GeoFix,
): Promise<null | { status: number; message: string; failureReason: string; minDistance?: number }> {
  const assigned = await storage.getEmployeeLocations(userId);
  if (assigned.length === 0) return null;

  const lat = fix ? parseFloat(String(fix.latitude)) : NaN;
  const lon = fix ? parseFloat(String(fix.longitude)) : NaN;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return {
      status: 400,
      message: "Location verification required. Please allow location access and try again.",
      failureReason: "Location verification required",
    };
  }

  let minDistance = Infinity;
  for (const site of assigned) {
    if (!site.latitude || !site.longitude) continue;
    const distance = calculateDistance(lat, lon, parseFloat(site.latitude), parseFloat(site.longitude));
    if (distance <= (site.radiusMeters || 100)) return null;
    minDistance = Math.min(minDistance, distance);
  }

  const names = assigned.map((site) => site.name).join(", ");
  return {
    status: 403,
    message: `You are not within range of any assigned work location (${names}). Please move closer to your assigned work location.`,
    failureReason: `Not within range of assigned locations: ${names}`,
    minDistance: Number.isFinite(minDistance) ? Math.round(minDistance) : undefined,
  };
}

/** An open clock-in younger than the auto clock-out window, if there is one. */
async function getOpenClockIn(userId: number) {
  const open = await storage.getActiveAttendanceRecord(userId);
  if (!open) return undefined;
  const ageMs = Date.now() - new Date(open.clockInTime).getTime();
  return ageMs < 14 * 60 * 60 * 1000 ? open : undefined;
}

// Liveness detection stub — placeholder until a local model is integrated.
// For now the stub always passes. PIN clock-in is the recommended production path.
async function performLivenessDetection(_imageData: string): Promise<{
  success: boolean;
  livenessScore: number;
  isLive: boolean;
  analysis?: any;
  recommendations?: string[];
  error?: string;
}> {
  // Stub: no real anti-spoofing. Always returns pass-through.
  console.log("Liveness check: stub (no real anti-spoofing) → pass-through");
  return {
    success: true,
    livenessScore: 100,
    isLive: true,
    analysis: { provider: 'stub', note: 'No real anti-spoofing — future project' },
    recommendations: []
  };
}

export function registerRoutes(app: Express): Server {

  // ── Health check (Railway / uptime monitors) ──────────────────────────────
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", uptime: process.uptime(), timestamp: new Date().toISOString() });
  });

  // ── Sign-in, step 1: email + password. Staff are signed in straight away;
  //    admins are emailed a 6-digit code and finish at /api/login/verify. ──
  app.post("/api/login", async (req, res) => {
    try {
      // SECURITY: never log req.body here — it contains plaintext credentials.
      const retryAfter = signInRetryAfter(req.ip);
      if (retryAfter) {
        return res.status(429).json({ message: "Too many failed sign-in attempts. Please try again later.", retryAfter });
      }

      const email = String(req.body?.email ?? "").trim().toLowerCase();
      const password = String(req.body?.password ?? "");
      const rawOrgId = req.body?.organizationId;
      const organizationId = rawOrgId === undefined || rawOrgId === null || rawOrgId === "" ? undefined : Number(rawOrgId);
      if (!email || !password) {
        return res.status(400).json({ message: "Enter your email and password" });
      }
      if (organizationId !== undefined && !Number.isInteger(organizationId)) {
        return res.status(400).json({ message: "Invalid organisation" });
      }

      const user = await storage.getUserByEmail(email, organizationId);
      const passwordOk = user ? await comparePasswords(password, user.password) : false;
      if (!user || !passwordOk || (organizationId !== undefined && user.organizationId !== organizationId)) {
        await RateLimiter.checkLimit("signIn", undefined, req.ip); // count the failure
        console.log("Login failed for", email);
        return res.status(401).json({ message: "Incorrect email or password" });
      }
      if (!user.isActive) {
        return res.status(401).json({ message: "This account has been deactivated. Please contact your administrator." });
      }

      if (user.role === "admin") {
        const codeEmail = user.email.trim().toLowerCase();
        if ((await countRecentCodes(codeEmail, "login", 15)) >= 6) {
          return res.status(429).json({ message: "Too many sign-in codes requested. Please wait 15 minutes and try again." });
        }
        const org = user.organizationId ? await storage.getOrganization(user.organizationId) : undefined;
        const { row, code } = await createEmailCode({ purpose: "login", email: codeEmail, userId: user.id });
        logCodeForDevelopment("login", codeEmail, code);
        const sent = await sendLoginCodeEmail({
          to: user.email,
          firstName: user.firstName || "there",
          organisationName: org?.name,
          code,
          expiresMinutes: CODE_TTL_MINUTES,
        });
        if (!emailWentOut(sent)) {
          return res.status(502).json({ message: "We couldn't send your sign-in code. Please try again in a minute." });
        }
        return res.json({ requiresCode: true, challenge: row.token, email: maskEmail(codeEmail), resendAfter: RESEND_COOLDOWN_SECONDS });
      }

      (req.session as any).userId = user.id;
      res.json(toSafeUser(user));
    } catch (error) {
      console.error("Login error:", error);
      res.status(500).json({ message: "Sign-in failed. Please try again." });
    }
  });

  // ── Sign-in, step 2 (admins): the 6-digit code from their inbox. ──
  app.post("/api/login/verify", createRateLimitMiddleware("emailCode"), async (req, res) => {
    try {
      const { challenge, code } = verifyEmailCodeSchema.parse(req.body ?? {});
      const check = await verifyEmailCode(challenge, code, "login");
      if (!check.ok) return res.status(check.status).json({ message: check.message });

      const user = check.row.userId ? await storage.getUser(check.row.userId) : undefined;
      if (!user || !user.isActive) {
        return res.status(401).json({ message: "This account is no longer active." });
      }
      (req.session as any).userId = user.id;
      res.json(toSafeUser(user));
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: error.errors[0]?.message || "Enter the 6-digit code from your email" });
      }
      console.error("Login verify error:", error);
      res.status(500).json({ message: "Sign-in failed. Please try again." });
    }
  });

  // ── "Send a new code" for both signup and admin sign-in. ──
  app.post("/api/auth/resend-code", createRateLimitMiddleware("emailCode"), async (req, res) => {
    try {
      const { challenge } = resendEmailCodeSchema.parse(req.body ?? {});
      const rotated = await rotateEmailCode(challenge);
      if (!rotated.ok) {
        return res.status(rotated.status).json({ message: rotated.message, retryAfter: rotated.retryAfter });
      }
      const { row, code } = rotated;

      let sent: SendResult;
      if (row.purpose === "signup") {
        const pending = row.payload as PendingSignup | null;
        if (!pending?.email) return res.status(400).json({ message: "This signup has expired. Please start again." });
        logCodeForDevelopment("signup", row.email, code);
        sent = await sendSignupCodeEmail({
          to: row.email,
          firstName: pending.firstName,
          organisationName: pending.orgName,
          code,
          expiresMinutes: CODE_TTL_MINUTES,
        });
      } else {
        const user = row.userId ? await storage.getUser(row.userId) : undefined;
        if (!user || !user.isActive) return res.status(400).json({ message: "This sign-in has expired. Please start again." });
        const org = user.organizationId ? await storage.getOrganization(user.organizationId) : undefined;
        logCodeForDevelopment("login", row.email, code);
        sent = await sendLoginCodeEmail({
          to: user.email,
          firstName: user.firstName || "there",
          organisationName: org?.name,
          code,
          expiresMinutes: CODE_TTL_MINUTES,
        });
      }
      if (!emailWentOut(sent)) {
        return res.status(502).json({ message: "We couldn't send a new code. Please try again in a minute." });
      }
      res.json({ ok: true, email: maskEmail(row.email), resendAfter: RESEND_COOLDOWN_SECONDS });
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ message: "This verification has expired. Please start again." });
      console.error("Resend code error:", error);
      res.status(500).json({ message: "Couldn't send a new code. Please try again." });
    }
  });

  app.post("/api/register", requireAdmin, async (req, res) => {
    try {
      const userData = registerSchema.parse(req.body);

      // Check if user already exists
      const existingUser = await storage.getUserByEmail(userData.email);
      if (existingUser) {
        return res.status(400).json({ message: "User already exists" });
      }

      // Hash password
      const hashedPassword = await hashPassword(userData.password);

      const { confirmPassword, ...userToCreate } = userData;
      const user = await storage.createUser({
        ...userToCreate,
        password: hashedPassword,
      });

      // Return user without password
      res.json(toSafeUser(user));
    } catch (error) {
      console.error("Registration error:", error);
      res.status(400).json({ message: "Registration failed" });
    }
  });

  app.post("/api/logout", (req, res) => {
    req.session?.destroy(() => {
      res.json({ message: "Logged out successfully" });
    });
  });

  // ── Public: organisation branding for the employee login page ──
  app.get("/api/org/:slug", async (req, res) => {
    try {
      const org = await storage.getOrganizationBySlug(req.params.slug);
      if (!org || org.isActive === false) return res.status(404).json({ message: "Organisation not found" });
      res.json(publicOrg(org));
    } catch {
      res.status(500).json({ message: "Server error" });
    }
  });

  // ── Public signup, step 1: check the details and email a 6-digit code.
  //    Nothing is created until the code is confirmed at /api/signup/verify. ──
  app.post("/api/signup", createRateLimitMiddleware("signup"), async (req, res) => {
    try {
      const data = signupSchema.parse(req.body);
      const email = data.email.trim().toLowerCase();
      const slug = data.slug.trim().toLowerCase();

      if (await storage.getOrganizationBySlug(slug)) {
        return res.status(400).json({ message: "That organisation link is already taken. Please choose another." });
      }
      if (await storage.getUserByEmail(email)) {
        return res.status(400).json({ message: "An account with this email already exists. Sign in instead." });
      }
      if ((await countRecentCodes(email, "signup", 60)) >= 5) {
        return res.status(429).json({ message: "Too many codes have been sent to this address. Please try again in an hour." });
      }

      const pending: PendingSignup = {
        orgName: data.orgName.trim(),
        slug,
        email,
        firstName: data.firstName.trim(),
        lastName: data.lastName.trim(),
        passwordHash: await hashPassword(data.password),
        plan: data.plan ?? "monthly",
      };
      const { row, code } = await createEmailCode({ purpose: "signup", email, payload: pending });
      logCodeForDevelopment("signup", email, code);
      const sent = await sendSignupCodeEmail({
        to: email,
        firstName: pending.firstName,
        organisationName: pending.orgName,
        code,
        expiresMinutes: CODE_TTL_MINUTES,
      });
      if (!emailWentOut(sent)) {
        return res.status(502).json({ message: "We couldn't send the verification email. Check the address and try again." });
      }

      res.json({ verificationRequired: true, challenge: row.token, email: maskEmail(email), resendAfter: RESEND_COOLDOWN_SECONDS });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: error.errors[0]?.message || "Invalid signup data", errors: error.errors });
      }
      console.error("Signup error:", error);
      res.status(500).json({ message: "Signup failed. Please try again." });
    }
  });

  // ── Public signup, step 2: the right code creates the organisation, the admin and the free month,
  //    then hands over to Stripe Checkout to save a card. ──
  app.post("/api/signup/verify", createRateLimitMiddleware("emailCode"), async (req, res) => {
    try {
      const { challenge, code } = verifyEmailCodeSchema.parse(req.body ?? {});
      const check = await verifyEmailCode(challenge, code, "signup");
      if (!check.ok) return res.status(check.status).json({ message: check.message });

      const pending = check.row.payload as PendingSignup | null;
      if (!pending?.email || !pending.slug || !pending.passwordHash) {
        return res.status(400).json({ message: "This signup has expired. Please start again." });
      }
      // The link or email may have been taken while the code was in the inbox
      if (await storage.getOrganizationBySlug(pending.slug)) {
        return res.status(409).json({ message: "That organisation link was taken in the meantime. Please start again with another." });
      }
      if (await storage.getUserByEmail(pending.email)) {
        return res.status(409).json({ message: "An account with this email already exists. Sign in instead." });
      }

      const trialEnd = new Date();
      trialEnd.setDate(trialEnd.getDate() + TRIAL_DAYS);
      const org = await storage.createOrganization({
        name: pending.orgName,
        slug: pending.slug,
        isActive: true,
        trialEndsAt: trialEnd,
      });
      const adminUser = await storage.createUser({
        email: pending.email,
        firstName: pending.firstName,
        lastName: pending.lastName,
        password: pending.passwordHash, // hashed in step 1
        role: "admin",
        organizationId: org.id,
        isActive: true,
      });
      await storage.updateOrganization(org.id, { adminId: adminUser.id });
      (req.session as any).userId = adminUser.id;

      // Collect a card now so billing starts automatically on day 31.
      // If Stripe is not configured (local dev) or errors, signup still succeeds.
      let checkoutUrl: string | null = null;
      try {
        const baseUrl = process.env.APP_URL || `${req.protocol}://${req.get("host")}`;
        checkoutUrl = await createCheckoutSession({ org, admin: adminUser, plan: pending.plan ?? "monthly", baseUrl });
      } catch (billingError) {
        console.error("Signup checkout session failed (continuing without card):", billingError);
      }

      res.json({
        user: toSafeUser(adminUser),
        organization: { id: org.id, name: org.name, slug: org.slug, trialEndsAt: org.trialEndsAt },
        checkoutUrl,
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: error.errors[0]?.message || "Enter the 6-digit code from your email" });
      }
      console.error("Signup verify error:", error);
      res.status(500).json({ message: "Signup failed. Please try again." });
    }
  });

  app.get("/api/user", requireAuth, (req, res) => {
    if (!req.user) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    res.json(toSafeUser(req.user));
  });

  // Return the current user's organisation info
  app.get("/api/organization", requireAuth, async (req, res) => {
    try {
      if (!req.user) return res.status(401).json({ message: "Not authenticated" });
      if (!req.user!.organizationId!) return res.status(404).json({ message: "No organisation" });
      const org = await storage.getOrganization(req.user!.organizationId!);
      if (!org) return res.status(404).json({ message: "Organisation not found" });
      res.json({ ...publicOrg(org), latenessGraceMinutes: org.latenessGraceMinutes ?? 5, timezone: org.timezone ?? "Europe/London", trialEndsAt: org.trialEndsAt });
    } catch {
      res.status(500).json({ message: "Server error" });
    }
  });

  // ── Admin: update branding of the employee login page ──
  app.put("/api/organization/branding", requireAdmin, async (req, res) => {
    try {
      const data = organizationBrandingSchema.parse(req.body ?? {});
      const updates: Record<string, unknown> = {};
      for (const key of ["logoUrl", "brandColor", "wallpaperUrl", "wallpaperPreset", "welcomeTitle", "welcomeMessage"] as const) {
        if (key in data) updates[key] = data[key] === "" ? null : data[key];
      }
      // A custom wallpaper replaces a preset and vice versa
      if (updates.wallpaperUrl) updates.wallpaperPreset = null;
      if (updates.wallpaperPreset) updates.wallpaperUrl = null;
      const org = await storage.updateOrganization(req.user!.organizationId!, updates);
      res.json(publicOrg(org));
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: error.errors[0]?.message || "Invalid branding", errors: error.errors });
      }
      console.error("Branding update error:", error);
      res.status(500).json({ message: "Failed to update branding" });
    }
  });

  // ── Admin: organisation settings (name, lateness grace, timezone) ──
  app.put("/api/organization/settings", requireAdmin, async (req, res) => {
    try {
      const data = organizationSettingsSchema.parse(req.body ?? {});
      const org = await storage.updateOrganization(req.user!.organizationId!, data);
      res.json({ ...publicOrg(org), latenessGraceMinutes: org.latenessGraceMinutes ?? 5, timezone: org.timezone ?? "Europe/London" });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: error.errors[0]?.message || "Invalid settings", errors: error.errors });
      }
      console.error("Settings update error:", error);
      res.status(500).json({ message: "Failed to update settings" });
    }
  });

  app.post("/api/register-face", requireAuth, async (req, res) => {
    try {
      const { faceData } = req.body as { faceData?: string };

      if (!faceData || typeof faceData !== "string" || faceData.trim().length === 0) {
        return res.status(400).json({ message: "Face data is required" });
      }

      // Defense in depth: require face_biometric consent before registration
      const orgId = req.user!.organizationId;
      if (orgId) {
        const consents = await storage.getUserConsents(req.user!.id, orgId);
        const hasFaceConsent = consents.some(
          (c: any) => c.consentType === 'face_biometric' && c.consentGiven && !c.revokedAt
        );
        if (!hasFaceConsent) {
          return res.status(403).json({
            message: "Biometric consent required before face registration"
          });
        }
      }

      let updatedUser: User | undefined;

      if (faceData.startsWith("data:image/")) {
        // Raw image uploads are no longer supported — the Python/InsightFace
        // pipeline has been removed. Clients must send face-api.js descriptors.
        return res.status(400).json({
          message: "Face registration requires a descriptor payload. Please update the app / refresh the page."
        });

      } else {
        // Parse the descriptor payload (advanced-training, { descriptor }, or a bare array).
        // Every descriptor must be exactly 128 finite numbers; anything else is rejected
        // so malformed data can never be stored and break clock-in later.
        const parsedPayload = parseRegistrationPayload(faceData);
        if (!parsedPayload) {
          return res.status(400).json({
            message: `Invalid face data: expected ${DESCRIPTOR_LENGTH}-dimensional face-api.js descriptor(s). Please retry face registration.`
          });
        }
        const embedding = parsedPayload.embedding;
        console.log(`Face registration for ${req.user!.email}: ${parsedPayload.samples} descriptor sample(s) averaged into centroid`);

        // Store the centroid RAW (un-normalised) — see server/lib/face-descriptor.ts
        updatedUser = await storage.updateUserFaceEmbedding(
          req.user!.id,
          req.user?.faceImageUrl ?? undefined,
          embedding
        );



      }

      if (!updatedUser) {
        throw new Error("Failed to update face data");
      }

      req.user = updatedUser;

      res.json({
        message: "Face registered successfully",
        user: toSafeUser(updatedUser),
        hasEmbedding: !!updatedUser.faceEmbedding
      });
    } catch (error) {
      console.error("Face registration error:", error);
      res.status(500).json({ message: "Failed to register face" });
    }
  });

  // Password change route for all authenticated users
  app.post("/api/user/change-password", requireAuth, async (req, res) => {
    try {
      // Create a simplified schema that only requires currentPassword and newPassword
      const passwordChangeSchema = z.object({
        currentPassword: z.string().min(6),
        newPassword: z.string().min(6),
      });

      const { currentPassword, newPassword } = passwordChangeSchema.parse(req.body);

      // Get fresh user data to ensure we have the latest password hash
      const user = await storage.getUser(req.user!.id);
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }

      // Verify current password
      const isPasswordValid = await comparePasswords(currentPassword, user.password);
      if (!isPasswordValid) {
        return res.status(401).json({ message: "Current password is incorrect" });
      }

      // Hash new password
      const hashedNewPassword = await hashPassword(newPassword);

      // Update password
      await storage.updateUserPassword(user.id, hashedNewPassword);

      console.log(`Password changed successfully for user ${user.email}`);
      res.json({ message: "Password changed successfully" });
    } catch (error) {
      console.error("Password change error:", error);
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Invalid input data" });
      }
      res.status(500).json({ message: "Failed to change password" });
    }
  });

  // Manager/Admin employee reference photo upload
  app.post("/api/employees/:id/face-image", requireAuth, async (req, res) => {
    try {
      // Check if user is manager or admin
      if (req.user!.role !== 'admin') {
        return res.status(403).json({ message: "Manager or Admin access required" });
      }

      const { imageData } = req.body;
      const employeeId = parseInt(req.params.id);

      if (!imageData || !imageData.startsWith('data:image/')) {
        return res.status(400).json({ message: "Invalid image data" });
      }

      // CRITICAL: Verify that the employee belongs to the same organization as the manager
      const employee = await storage.getUser(employeeId);
      if (!employee) {
        return res.status(404).json({ message: "Employee not found" });
      }

      if (employee.organizationId !== req.user!.organizationId!) {
        return res.status(403).json({ message: "Access denied - employee not in your organization" });
      }

      // Basic image validation
      const base64 = imageData.replace(/^data:image\/[a-z]+;base64,/, '');
      if (base64.length < 1000) {
        return res.status(400).json({
          message: "Image appears to be too small or invalid"
        });
      }

      // Analyze face quality
      const qualityCheck = await analyzeFaceQuality(imageData);

      if (!qualityCheck.isGoodQuality) {
        return res.status(400).json({
          message: "Poor image quality",
          issues: qualityCheck.issues,
          recommendations: [
            "Ensure good lighting",
            "Make sure face is clearly visible",
            "Avoid blurry images",
            "Remove sunglasses"
          ]
        });
      }

      // Store face image (reference photo only — not an embedding)
      const s3Result = await uploadFaceImage(employeeId, imageData);

      if (!s3Result.success) {
        throw new Error(s3Result.error || 'Image storage failed');
      }

      // Update database with reference photo
      await storage.updateUserFaceImage(employeeId, s3Result.imageUrl!);

      // Get updated user
      const updatedUser = await storage.getUser(employeeId);
      if (!updatedUser) {
        throw new Error('Failed to retrieve updated user');
      }

      const safeUser = toSafeUser(updatedUser);
      res.json({
        message: "Reference photo saved. Note: this does NOT register the employee for face clock-in — the employee must register their face from their own device (Welcome page → face registration).",
        user: safeUser,
      });

    } catch (error) {
      console.error("Reference photo upload error:", error);
      res.status(500).json({ message: "Failed to upload reference photo" });
    }
  });

  // Location management routes
  app.get("/api/locations", requireAuth, async (req, res) => {
    try {
      const locations = await storage.getActiveLocations(req.user!.organizationId!);
      res.json(locations);
    } catch (error) {
      console.error("Get locations error:", error);
      res.status(500).json({ message: "Failed to get locations" });
    }
  });

  app.post("/api/locations", requireAdmin, async (req, res) => {
    try {
      // Add organizationId from the authenticated user
      const locationData = {
        ...req.body,
        organizationId: req.user!.organizationId!
      };

      const validatedData = insertLocationSchema.parse(locationData);
      const location = await storage.createLocation(validatedData);
      res.json(location);
    } catch (error) {
      console.error("Create location error:", error);
      res.status(500).json({ message: "Failed to create location" });
    }
  });

  app.put("/api/locations/:id", requireAdmin, async (req, res) => {
    try {
      const locationId = parseInt(req.params.id);

      // Verify the location belongs to the admin's organization
      const existingLocation = await db.select().from(locations).where(eq(locations.id, locationId)).limit(1);
      if (existingLocation.length === 0) {
        return res.status(404).json({ message: "Location not found" });
      }

      if (existingLocation[0].organizationId !== req.user!.organizationId!) {
        return res.status(403).json({ message: "Access denied - location not in your organization" });
      }

      const updates = req.body;
      const location = await storage.updateLocation(locationId, updates);
      res.json(location);
    } catch (error) {
      console.error("Update location error:", error);
      res.status(500).json({ message: "Failed to update location" });
    }
  });

  app.delete("/api/locations/:id", requireAdmin, async (req, res) => {
    try {
      const locationId = parseInt(req.params.id);

      // Check if location exists and belongs to the admin's organization
      const location = await db.select().from(locations).where(eq(locations.id, locationId)).limit(1);
      if (location.length === 0) {
        return res.status(404).json({ message: "Location not found" });
      }

      if (location[0].organizationId !== req.user!.organizationId!) {
        return res.status(403).json({ message: "Access denied - location not in your organization" });
      }

      await storage.deleteLocation(locationId);
      res.json({ message: "Location deleted successfully" });
    } catch (error) {
      console.error("Delete location error:", error);
      if ((error as any).code === '23503') {
        res.status(400).json({
          message: "Cannot delete location: it has associated data. Please contact system administrator."
        });
      } else {
        res.status(500).json({ message: "Failed to delete location" });
      }
    }
  });

  // Employee location assignments (Manager only)
  app.get("/api/employee-locations", requireAdmin, async (req, res) => {
    try {
      const assignments = await storage.getAllEmployeeLocationAssignments(req.user!.organizationId!);
      res.json(assignments);
    } catch (error) {
      console.error("Get employee locations error:", error);
      res.status(500).json({ message: "Failed to get employee location assignments" });
    }
  });

  app.post("/api/employee-locations", requireAdmin, async (req, res) => {
    try {
      // SECURITY: do not log req.body — may contain sensitive assignment data.

      // Ensure we have valid data
      let userId, locationId;

      if (typeof req.body === 'string') {
        const parsed = JSON.parse(req.body);
        userId = parsed.userId;
        locationId = parsed.locationId;
      } else {
        userId = req.body.userId;
        locationId = req.body.locationId;
      }

      console.log("Parsed userId:", userId, "locationId:", locationId);

      if (!userId || !locationId) {
        return res.status(400).json({ message: "User ID and Location ID are required" });
      }

      const assignment = await storage.assignEmployeeToLocation({
        userId: parseInt(userId.toString()),
        locationId: parseInt(locationId.toString()),
        assignedById: req.user!.id,
        organizationId: req.user!.organizationId!
      });

      console.log("Assignment created:", assignment);
      res.json(assignment);
    } catch (error) {
      console.error("Assign employee location error:", error);
      res.status(500).json({ message: "Failed to assign employee to location", error: (error as Error).message });
    }
  });

  app.delete("/api/employee-locations/:userId/:locationId", requireAdmin, async (req, res) => {
    try {
      const userId = parseInt(req.params.userId);
      const locationId = parseInt(req.params.locationId);

      await storage.removeEmployeeFromLocation(userId, locationId);
      res.json({ message: "Employee removed from location" });
    } catch (error) {
      console.error("Remove employee location error:", error);
      res.status(500).json({ message: "Failed to remove employee from location" });
    }
  });

  app.get("/api/my-locations", requireAuth, async (req, res) => {
    try {
      const locations = await storage.getEmployeeLocations(req.user!.id);
      res.json(locations);
    } catch (error) {
      console.error("Get my locations error:", error);
      res.status(500).json({ message: "Failed to get assigned locations" });
    }
  });



  // Enhanced face verification with liveness detection and audit logging
  app.post("/api/verify-face",
    requireAuth,
    createAuthRateLimitMiddleware('faceVerification'),
    async (req, res) => {
      try {
        const { imageData, descriptor, location, userLocation, action, deviceInfo: clientDeviceInfo } = req.body;
        const finalLocation = location || userLocation;
        const deviceInfo = AuditLogger.extractDeviceInfo(req);
        const fingerprint = DeviceFingerprinting.generateFingerprint(req, clientDeviceInfo);

        // Check for suspicious activity
        const suspiciousActivities = await DeviceFingerprinting.detectSuspiciousActivity(
          req.user!.id,
          DeviceFingerprinting.extractDeviceInfo(req, clientDeviceInfo),
          finalLocation ? { latitude: parseFloat(finalLocation.latitude), longitude: parseFloat(finalLocation.longitude) } : undefined
        );

        // Log suspicious activities
        for (const activity of suspiciousActivities) {
          console.warn(`[SECURITY] Suspicious activity detected for user ${req.user!.id}:`, activity);
        }

        // Register device if new
        const isKnownDevice = await DeviceFingerprinting.isKnownDevice(req.user!.id, fingerprint);
        if (!isKnownDevice) {
          await DeviceFingerprinting.registerDevice(
            req.user!.id,
            DeviceFingerprinting.extractDeviceInfo(req, clientDeviceInfo),
            false // Not trusted initially
          );
        } else {
          await DeviceFingerprinting.updateDeviceActivity(req.user!.id, fingerprint);
        }

        console.log("Enhanced face verification request:", {
          user: req.user?.email,
          hasImageData: !!imageData,
          hasDescriptor: Array.isArray(descriptor),
          hasLocation: !!finalLocation,
          locationData: finalLocation,
          action
        });

        // Require a real face embedding (not just a reference photo)
        const userEmbedding = req.user?.faceEmbedding;
        const hasEmbedding = Array.isArray(userEmbedding) ? userEmbedding.length > 0 : Boolean(userEmbedding);
        if (!hasEmbedding) {
          await AuditLogger.logFaceVerification(
            req.user!.id,
            req.user!.organizationId!,
            false,
            {
              deviceInfo,
              failureReason: "No face embedding registered",
              metadata: { action }
            }
          );

          return res.status(400).json({
            message: "Face verification isn't set up yet. Go to Settings → Clock-In Settings → Set up face verification.",
            canUsePin: req.user!.pinEnabled
          });
        }

        // Step 1: Location verification
        // If employee has assigned locations, enforce geofencing.
        // If no locations are assigned, skip geofencing — they can clock in from anywhere.
        const assignedLocations = await storage.getEmployeeLocations(req.user!.id);
        console.log("User assigned locations:", assignedLocations);

        if (assignedLocations.length > 0) {
          if (!finalLocation || (!finalLocation.latitude || !finalLocation.longitude)) {
            await AuditLogger.logFaceVerification(
              req.user!.id,
              req.user!.organizationId!,
              false,
              {
                deviceInfo,
                failureReason: "Location verification required",
                metadata: { action }
              }
            );

            return res.status(400).json({
              message: "Location verification required. Please enable location services and try again.",
              canUsePin: req.user!.pinEnabled
            });
          }

          // Find the closest assigned location
          let closestLocation = null;
          let minDistance = Infinity;

          for (const assignedLocation of assignedLocations) {
            if (assignedLocation.latitude && assignedLocation.longitude) {
              const distance = calculateDistance(
                parseFloat(finalLocation.latitude),
                parseFloat(finalLocation.longitude),
                parseFloat(assignedLocation.latitude),
                parseFloat(assignedLocation.longitude)
              );

              console.log(`Distance to ${assignedLocation.name}: ${distance}m (allowed: ${assignedLocation.radiusMeters}m)`);

              if (distance <= (assignedLocation.radiusMeters || 100) && distance < minDistance) {
                minDistance = distance;
                closestLocation = assignedLocation;
              }
            }
          }

          if (!closestLocation) {
            const locationNames = assignedLocations.map(loc => loc.name).join(', ');

            await AuditLogger.logFaceVerification(
              req.user!.id,
              req.user!.organizationId!,
              false,
              {
                locationLatitude: parseFloat(finalLocation.latitude),
                locationLongitude: parseFloat(finalLocation.longitude),
                deviceInfo,
                failureReason: `Not within range of assigned locations: ${locationNames}`,
                metadata: { action, minDistance }
              }
            );

            return res.status(403).json({
              message: `You are not within range of any assigned work location (${locationNames}). Please move closer to your assigned work location.`,
              canUsePin: req.user!.pinEnabled
            });
          }

          console.log(`Location verification passed for ${closestLocation.name} (${minDistance}m away)`);
        }

        // Step 2: Liveness Detection
        console.log(`Starting liveness detection for ${req.user!.email}`);

        const livenessResult = await performLivenessDetection(imageData);

        if (!livenessResult.success) {
          await AuditLogger.logFaceVerification(
            req.user!.id,
            req.user!.organizationId!,
            false,
            {
              locationLatitude: finalLocation ? parseFloat(finalLocation.latitude) : undefined,
              locationLongitude: finalLocation ? parseFloat(finalLocation.longitude) : undefined,
              deviceInfo,
              failureReason: `Liveness detection failed: ${livenessResult.error}`,
              metadata: { action, livenessScore: livenessResult.livenessScore }
            }
          );

          return res.status(400).json({
            verified: false,
            message: `Liveness detection failed: ${livenessResult.error}`,
            canUsePin: req.user!.pinEnabled
          });
        }

        if (!livenessResult.isLive) {
          await AuditLogger.logFaceVerification(
            req.user!.id,
            req.user!.organizationId!,
            false,
            {
              locationLatitude: finalLocation ? parseFloat(finalLocation.latitude) : undefined,
              locationLongitude: finalLocation ? parseFloat(finalLocation.longitude) : undefined,
              livenessScore: livenessResult.livenessScore,
              deviceInfo,
              failureReason: `Liveness detection failed - possible spoofing attempt`,
              metadata: {
                action,
                livenessScore: livenessResult.livenessScore,
                analysis: livenessResult.analysis,
                recommendations: livenessResult.recommendations
              }
            }
          );

          return res.status(400).json({
            verified: false,
            message: `Liveness verification failed. ${livenessResult.recommendations?.[0] || 'Please ensure you are using a live camera feed.'}`,
            canUsePin: req.user!.pinEnabled,
            livenessScore: livenessResult.livenessScore,
            recommendations: livenessResult.recommendations
          });
        }

        console.log(`Liveness detection passed with score: ${livenessResult.livenessScore}`);

        // Step 3: Face Recognition — descriptor match is the ONLY path
        console.log(`Starting descriptor-based face match for ${req.user!.email}`);

        // Validate the probe descriptor: exactly 128 finite numbers from face-api.js
        if (!isFaceDescriptor(descriptor)) {
          await AuditLogger.logFaceVerification(
            req.user!.id,
            req.user!.organizationId!,
            false,
            {
              deviceInfo,
              failureReason: `Malformed or missing descriptor from client (length ${Array.isArray(descriptor) ? descriptor.length : "n/a"})`,
              metadata: { action }
            }
          );

          return res.status(400).json({
            verified: false,
            message: "Face verification needs an on-device face scan. Please refresh the page and try again.",
            canUsePin: req.user!.pinEnabled
          });
        }

        // Validate the stored embedding. Rows written by older builds may hold
        // non-descriptor data; tell the user to re-register instead of throwing a 500.
        const storedEmbedding = req.user!.faceEmbedding;
        if (!isFaceDescriptor(storedEmbedding)) {
          await AuditLogger.logFaceVerification(
            req.user!.id,
            req.user!.organizationId!,
            false,
            {
              deviceInfo,
              failureReason: "Stored face embedding is not a valid 128-d descriptor — user must re-register",
              metadata: { action }
            }
          );

          return res.status(400).json({
            verified: false,
            message: "Your stored face data is invalid or from an older version. Please re-register your face in Settings → Clock-In Settings, or use your PIN.",
            canUsePin: req.user!.pinEnabled
          });
        }

        // Compare RAW descriptors with plain Euclidean distance. face-api.js's
        // standard 0.6 threshold applies to raw vectors — do not L2-normalise
        // first (that shrinks distances ≈30% and lets different people through).
        const dist = euclideanDistance(storedEmbedding, descriptor);
        const threshold = getFaceMatchThreshold();
        const isMatch = dist <= threshold;

        console.log(`Descriptor match: distance=${dist.toFixed(4)} threshold=${threshold} → ${isMatch ? 'PASS' : 'FAIL'}`);

        const faceConfidence = Math.max(0, 100 - (dist * 100));

        if (isMatch) {
          // SUCCESS — create attendance record
          await AuditLogger.logFaceVerification(
            req.user!.id,
            req.user!.organizationId!,
            true,
            {
              faceConfidence,
              livenessScore: livenessResult.livenessScore,
              locationLatitude: finalLocation ? parseFloat(finalLocation.latitude) : undefined,
              locationLongitude: finalLocation ? parseFloat(finalLocation.longitude) : undefined,
              deviceInfo,
              metadata: { action, distance: dist, threshold, engine: 'face-api.js' }
            }
          );

          let attendanceRecord;
          if (action === 'out') {
            // The latest open session, even if it's the second one today
            const openRecord = await getOpenClockIn(req.user!.id);
            if (!openRecord) {
              return res.status(400).json({
                verified: false,
                message: "You're not clocked in, so there's nothing to clock out of.",
                canUsePin: req.user!.pinEnabled
              });
            }
            attendanceRecord = await storage.updateAttendanceRecord(openRecord.id, { clockOutTime: new Date() });
          } else {
            if (await getOpenClockIn(req.user!.id)) {
              return res.status(400).json({
                verified: false,
                message: "You're already clocked in. Clock out first.",
                canUsePin: req.user!.pinEnabled
              });
            }
            attendanceRecord = await storage.createAttendanceRecord({
              userId: req.user!.id,
              organizationId: req.user!.organizationId!,
              clockInTime: new Date(),
              date: await todayKeyForOrg(req.user!.organizationId),
              checkInMethod: 'face',
            });
          }

          return res.json({
            verified: true,
            distance: dist,
            threshold,
            faceConfidence,
            livenessScore: livenessResult.livenessScore,
            action: action || 'in',
            message: `Face verified successfully! You have been clocked ${action === 'out' ? 'out' : 'in'}.`,
            attendance: attendanceRecord
          });
        } else {
          // FAIL — face didn't match
          await AuditLogger.logFaceVerification(
            req.user!.id,
            req.user!.organizationId!,
            false,
            {
              faceConfidence,
              livenessScore: livenessResult.livenessScore,
              locationLatitude: finalLocation ? parseFloat(finalLocation.latitude) : undefined,
              locationLongitude: finalLocation ? parseFloat(finalLocation.longitude) : undefined,
              deviceInfo,
              failureReason: `Descriptor distance ${dist.toFixed(4)} exceeds threshold ${threshold}`,
              metadata: { action, distance: dist, threshold, engine: 'face-api.js' }
            }
          );

          console.log(`✗ Face verification REJECTED for ${req.user!.email} (distance=${dist.toFixed(4)})`);
          await recordAuthFailure(req);
          return res.status(400).json({
            verified: false,
            message: "Face didn't match. Try better lighting, or use your PIN.",
            canUsePin: req.user!.pinEnabled,
            technical_details: {
              distance: dist.toFixed(4),
              threshold,
              livenessScore: livenessResult.livenessScore
            }
          });
        }
      } catch (error) {
        console.error("Face verification error:", error);
        return res.status(500).json({
          message: "Face verification failed",
          canUsePin: req.user?.pinEnabled || false
        });
      }
    });

  // PIN Authentication endpoints
  app.post("/api/setup-pin",
    requireAuth,
    createRateLimitMiddleware('pinSetup'),
    async (req, res) => {
      try {
        const validation = setupPinSchema.safeParse(req.body);

        if (!validation.success) {
          return res.status(400).json({
            message: "Invalid PIN format",
            errors: validation.error.errors
          });
        }

        const { pin } = validation.data;
        const hashedPin = await hashPassword(pin);

        await storage.updateUserPin(req.user!.id, hashedPin);

        res.json({
          message: "PIN set up successfully",
          pinEnabled: true
        });
      } catch (error) {
        console.error("PIN setup error:", error);
        res.status(500).json({ message: "Failed to set up PIN" });
      }
    });

  app.post("/api/verify-pin",
    requireAuth,
    createAuthRateLimitMiddleware('pinVerification'),
    async (req, res) => {
      try {
        const { pin, location, userLocation, action } = req.body;
        const finalLocation = location || userLocation;
        const deviceInfo = AuditLogger.extractDeviceInfo(req);

        const validation = verifyPinSchema.safeParse({ pin });

        if (!validation.success) {
          await AuditLogger.logPinVerification(
            req.user!.id,
            req.user!.organizationId!,
            false,
            {
              deviceInfo,
              failureReason: "Invalid PIN format",
              metadata: { action }
            }
          );

          return res.status(400).json({
            message: "Invalid PIN format",
            errors: validation.error.errors
          });
        }

        if (!req.user!.pinEnabled || !req.user!.pinHash) {
          await AuditLogger.logPinVerification(
            req.user!.id,
            req.user!.organizationId!,
            false,
            {
              deviceInfo,
              failureReason: "PIN not enabled for user",
              metadata: { action }
            }
          );

          return res.status(400).json({
            message: "PIN authentication not enabled for your account"
          });
        }

        const isValidPin = await comparePasswords(pin, req.user!.pinHash);

        if (!isValidPin) {
          await AuditLogger.logPinVerification(
            req.user!.id,
            req.user!.organizationId!,
            false,
            {
              deviceInfo,
              failureReason: "Invalid PIN provided",
              metadata: { action }
            }
          );

          await recordAuthFailure(req);
          return res.status(400).json({
            message: "Invalid PIN. Please try again.",
            verified: false
          });
        }

        if (action !== 'out') {
          // Same site rule as face clock-in: staff tied to a site must be there.
          const fence = await checkGeofence(req.user!.id, finalLocation);
          if (fence) {
            await AuditLogger.logPinVerification(
              req.user!.id,
              req.user!.organizationId!,
              false,
              {
                locationLatitude: finalLocation ? parseFloat(finalLocation.latitude) : undefined,
                locationLongitude: finalLocation ? parseFloat(finalLocation.longitude) : undefined,
                deviceInfo,
                failureReason: fence.failureReason,
                metadata: { action, minDistance: fence.minDistance }
              }
            );
            return res.status(fence.status).json({ verified: false, message: fence.message });
          }

          if (await getOpenClockIn(req.user!.id)) {
            return res.status(400).json({ verified: false, message: "You're already clocked in. Clock out first." });
          }
        }

        // Log successful PIN verification
        await AuditLogger.logPinVerification(
          req.user!.id,
          req.user!.organizationId!,
          true,
          {
            locationLatitude: finalLocation ? parseFloat(finalLocation.latitude) : undefined,
            locationLongitude: finalLocation ? parseFloat(finalLocation.longitude) : undefined,
            deviceInfo,
            metadata: { action }
          }
        );

        // Update last PIN used timestamp
        await db.update(users)
          .set({ lastPinUsed: new Date() })
          .where(eq(users.id, req.user!.id));

        // Create attendance record based on action
        let attendanceRecord;
        if (action === 'out') {
          // The latest open session, even if it's the second one today
          const openRecord = await getOpenClockIn(req.user!.id);

          if (!openRecord) {
            return res.status(400).json({
              verified: false,
              message: "You're not clocked in, so there's nothing to clock out of."
            });
          }

          attendanceRecord = await storage.updateAttendanceRecord(openRecord.id, {
            clockOutTime: new Date(),
          });
        } else {
          attendanceRecord = await storage.createAttendanceRecord({
            userId: req.user!.id,
            organizationId: req.user!.organizationId!,
            clockInTime: new Date(),
            date: await todayKeyForOrg(req.user!.organizationId),
            checkInMethod: 'pin'
          });
        }

        res.json({
          verified: true,
          action: action || 'in',
          message: `PIN verified successfully! You have been clocked ${action === 'out' ? 'out' : 'in'}.`,
          attendance: attendanceRecord,
          method: 'pin'
        });
      } catch (error) {
        console.error("PIN verification error:", error);
        res.status(500).json({ message: "PIN verification failed" });
      }
    });

  // Audit logging endpoints for managers/admins
  app.get("/api/audit-logs", requireAuth, async (req, res) => {
    try {
      if (req.user!.role !== 'admin') {
        return res.status(403).json({ message: "Access denied" });
      }

      const { userId, limit = 50, offset = 0, verificationType, success, startDate, endDate } = req.query;

      const logs = await AuditLogger.getOrganizationAuditLogs(
        req.user!.organizationId!,
        parseInt(limit as string),
        parseInt(offset as string),
        {
          userId: userId ? parseInt(userId as string) : undefined,
          verificationType: verificationType as 'face' | 'pin' | undefined,
          success: success ? success === 'true' : undefined,
          startDate: startDate ? new Date(startDate as string) : undefined,
          endDate: endDate ? new Date(endDate as string) : undefined
        }
      );

      res.json({ logs });
    } catch (error) {
      console.error("Get audit logs error:", error);
      res.status(500).json({ message: "Failed to retrieve audit logs" });
    }
  });

  app.get("/api/audit-logs/:userId", requireAuth, async (req, res) => {
    try {
      if (req.user!.role !== 'admin') {
        return res.status(403).json({ message: "Access denied" });
      }

      const { userId } = req.params;
      const { limit = 50, offset = 0 } = req.query;

      const logs = await AuditLogger.getUserAuditLogs(
        parseInt(userId),
        req.user!.organizationId!,
        parseInt(limit as string),
        parseInt(offset as string)
      );

      res.json({ logs });
    } catch (error) {
      console.error("Get user audit logs error:", error);
      res.status(500).json({ message: "Failed to retrieve user audit logs" });
    }
  });

  app.get("/api/security-alerts", requireAuth, async (req, res) => {
    try {
      if (req.user!.role !== 'admin') {
        return res.status(403).json({ message: "Access denied" });
      }

      const alerts = await AuditLogger.generateSecurityAlerts(req.user!.organizationId!);

      res.json({ alerts });
    } catch (error) {
      console.error("Get security alerts error:", error);
      res.status(500).json({ message: "Failed to retrieve security alerts" });
    }
  });

  // Anomaly detection endpoints
  app.get("/api/anomalies", requireAuth, async (req, res) => {
    try {
      if (req.user!.role !== 'admin') {
        return res.status(403).json({ message: "Access denied" });
      }

      const { hours = '24' } = req.query;
      const anomalies = await AnomalyDetection.runAnomalyDetection(req.user!.organizationId!);

      res.json({ anomalies });
    } catch (error) {
      console.error("Get anomalies error:", error);
      res.status(500).json({ message: "Failed to retrieve anomalies" });
    }
  });

  app.get("/api/security-metrics", requireAuth, async (req, res) => {
    try {
      if (req.user!.role !== 'admin') {
        return res.status(403).json({ message: "Access denied" });
      }

      const metrics = await AnomalyDetection.generateSecurityMetrics(req.user!.organizationId!);

      res.json({ metrics });
    } catch (error) {
      console.error("Get security metrics error:", error);
      res.status(500).json({ message: "Failed to retrieve security metrics" });
    }
  });

  // Device management endpoints
  app.get("/api/devices", requireAuth, async (req, res) => {
    try {
      const devices = await DeviceFingerprinting.getUserDevices(req.user!.id);

      res.json({ devices });
    } catch (error) {
      console.error("Get user devices error:", error);
      res.status(500).json({ message: "Failed to retrieve devices" });
    }
  });

  app.post("/api/devices/:fingerprint/trust", requireAuth, async (req, res) => {
    try {
      const { fingerprint } = req.params;

      const success = await DeviceFingerprinting.trustDevice(req.user!.id, fingerprint);

      if (success) {
        res.json({ message: "Device trusted successfully" });
      } else {
        res.status(404).json({ message: "Device not found" });
      }
    } catch (error) {
      console.error("Trust device error:", error);
      res.status(500).json({ message: "Failed to trust device" });
    }
  });

  app.delete("/api/devices/:fingerprint", requireAuth, async (req, res) => {
    try {
      const { fingerprint } = req.params;

      const success = await DeviceFingerprinting.removeDevice(req.user!.id, fingerprint);

      if (success) {
        res.json({ message: "Device removed successfully" });
      } else {
        res.status(404).json({ message: "Device not found" });
      }
    } catch (error) {
      console.error("Remove device error:", error);
      res.status(500).json({ message: "Failed to remove device" });
    }
  });

  app.get("/api/device-security-summary", requireAuth, async (req, res) => {
    try {
      const summary = await DeviceFingerprinting.getDeviceSecuritySummary(req.user!.id);

      res.json({ summary });
    } catch (error) {
      console.error("Get device security summary error:", error);
      res.status(500).json({ message: "Failed to retrieve device security summary" });
    }
  });

  // Attendance management
  // Retired: this endpoint trusted a client-sent "verified" flag, so anyone could clock in
  // without a face scan, PIN or site check. Clock-ins now only happen in /api/verify-face
  // and /api/verify-pin, which verify on the server.
  app.post("/api/clock-in", requireAuth, (_req, res) => {
    res.status(410).json({ message: "Clock in with your face or PIN from the dashboard." });
  });

  app.post("/api/clock-out", requireAuth, async (req, res) => {
    try {
      // Same rule as the dashboard's "clocked in" state: the latest open session within the
      // auto clock-out window, even if it started before midnight (night shifts).
      const activeRecord = await getOpenClockIn(req.user!.id);

      if (!activeRecord) {
        return res.status(400).json({ message: "You are not currently clocked in" });
      }

      const updatedRecord = await storage.updateAttendanceRecord(activeRecord.id, {
        clockOutTime: new Date(),
      });

      console.log(`User ${req.user!.email} clocked out from session ${activeRecord.id}`);
      res.json(updatedRecord);
    } catch (error) {
      console.error("Clock out error:", error);
      res.status(500).json({ message: "Failed to clock out" });
    }
  });

  // Manual check-in for managers
  app.post("/api/manual-clock-in", requireAdmin, async (req, res) => {
    try {
      const { userId, date, clockInTime, locationId, notes } = req.body;

      const attendanceRecord = await storage.createAttendanceRecord({
        userId,
        organizationId: req.user!.organizationId!,
        clockInTime: new Date(clockInTime),
        date,
        locationId,
        checkInMethod: "manual",
        manuallyApprovedBy: req.user!.id,
        notes
      });

      res.json(attendanceRecord);
    } catch (error) {
      console.error("Manual clock in error:", error);
      res.status(500).json({ message: "Failed to manually clock in user" });
    }
  });

  // Manual clock-out for managers
  app.post("/api/manual-clock-out", requireAdmin, async (req, res) => {
    try {
      const { userId, clockOutTime, notes } = req.body;

      if (!userId) {
        return res.status(400).json({ message: "User ID is required" });
      }

      const today = await todayKeyForOrg(req.user!.organizationId);

      // Find the most recent active record for the user
      const records = await storage.getUserAttendanceRecords(userId, 20);
      const todayRecords = records.filter(record => record.date === today);

      // Find the most recent record that doesn't have a clock-out time
      const activeRecord = todayRecords
        .sort((a, b) => new Date(b.clockInTime).getTime() - new Date(a.clockInTime).getTime())
        .find(record => !record.clockOutTime);

      if (!activeRecord) {
        return res.status(400).json({ message: "This user is not currently clocked in" });
      }

      // Double check that this record hasn't already been clocked out
      if (activeRecord.clockOutTime) {
        return res.status(400).json({ message: "This session is already clocked out" });
      }

      const finalClockOutTime = clockOutTime ? new Date(clockOutTime) : new Date();
      const totalMinutes = differenceInMinutes(finalClockOutTime, new Date(activeRecord.clockInTime));
      const totalHours = (totalMinutes / 60).toFixed(2);

      const updatedRecord = await storage.updateAttendanceRecord(activeRecord.id, {
        clockOutTime: finalClockOutTime,
        notes: notes || activeRecord.notes
      });

      console.log(`Manager ${req.user!.email} clocked out user ${userId} from session ${activeRecord.id}`);
      res.json(updatedRecord);
    } catch (error) {
      console.error("Manual clock out error:", error);
      res.status(500).json({ message: "Failed to manually clock out user" });
    }
  });

  // Attendance reporting
  app.get("/api/attendance", requireAuth, async (req, res) => {
    try {
      let records;

      if (req.user!.role === "employee") {
        // Employees see only their own records
        records = await storage.getUserAttendanceRecords(req.user!.id, 30);
      } else {
        // Admins see all records from their organization
        records = await storage.getAllAttendanceRecords(100, req.user!.organizationId!);
      }

      // Attach scheduled shift + lateness verdict to each record
      if (records.length > 0) {
        const orgId = req.user!.organizationId!;
        const org = await storage.getOrganization(orgId);
        const tz = org?.timezone || DEFAULT_TZ;
        const grace = org?.latenessGraceMinutes ?? 5;
        const dates = records.map((r) => r.date).sort();
        const [templates, overrides] = await Promise.all([
          req.user!.role === "employee" ? storage.getShiftTemplatesForUser(req.user!.id) : storage.getShiftTemplatesForOrg(orgId),
          req.user!.role === "employee" ? storage.getShiftsForUser(req.user!.id, dates[0], dates[dates.length - 1]) : storage.getShiftsForOrg(orgId, dates[0], dates[dates.length - 1]),
        ]);
        return res.json(annotateRecords(records, templates, overrides, grace, tz));
      }

      res.json(records);
    } catch (error) {
      console.error("Get attendance error:", error);
      res.status(500).json({ message: "Failed to get attendance records" });
    }
  });

  // Get employee time analytics for managers
  app.get("/api/analytics/employees", requireAdmin, async (req, res) => {
    try {
      // CRITICAL: Only get users from the same organization as the manager
      const employees = await storage.getAllUsers(req.user!.organizationId!);
      const employeeAnalytics = [];

      for (const employee of employees.filter(u => u.role === 'employee')) {
        // Get last 30 days of records
        const records = await storage.getUserAttendanceRecords(employee.id, 50);

        // Calculate this week's hours
        const weekStart = startOfWeek(new Date(), { weekStartsOn: 1 }); // Monday
        const weekEnd = endOfWeek(new Date(), { weekStartsOn: 1 });

        const thisWeekRecords = records.filter(record => {
          const recordDate = new Date(record.date);
          return recordDate >= weekStart && recordDate <= weekEnd && record.clockOutTime;
        });

        const thisWeekHours = thisWeekRecords.reduce((total, record) => {
          if (record.clockOutTime) {
            const minutes = differenceInMinutes(new Date(record.clockOutTime), new Date(record.clockInTime));
            return total + (minutes / 60);
          }
          return total;
        }, 0);

        // Calculate this month's hours
        const monthStart = startOfMonth(new Date());
        const monthEnd = endOfMonth(new Date());

        const thisMonthRecords = records.filter(record => {
          const recordDate = new Date(record.date);
          return recordDate >= monthStart && recordDate <= monthEnd && record.clockOutTime;
        });

        const thisMonthHours = thisMonthRecords.reduce((total, record) => {
          if (record.clockOutTime) {
            const minutes = differenceInMinutes(new Date(record.clockOutTime), new Date(record.clockInTime));
            return total + (minutes / 60);
          }
          return total;
        }, 0);

        // Calculate today's status using single source of truth
        const today = await todayKeyForOrg(req.user!.organizationId);
        const todayRecords = records.filter(record => record.date === today);

        // Use the global active record check
        const activeRecord = await storage.getActiveAttendanceRecord(employee.id);
        const MAX_SHIFT_MS = 14 * 60 * 60 * 1000;
        const isCurrentlyWorking = !!activeRecord
          && (Date.now() - new Date(activeRecord.clockInTime).getTime()) < MAX_SHIFT_MS;

        const todayHours = todayRecords.reduce((total, record) => {
          if (record.clockOutTime) {
            const minutes = differenceInMinutes(new Date(record.clockOutTime), new Date(record.clockInTime));
            return total + (minutes / 60);
          } else {
            // Cap open session at MAX_SHIFT_HOURS
            const elapsedMs = Date.now() - new Date(record.clockInTime).getTime();
            const cappedMs = Math.min(elapsedMs, MAX_SHIFT_MS);
            return total + (cappedMs / 3600000);
          }
          return total;
        }, 0);

        employeeAnalytics.push({
          id: employee.id,
          name: `${employee.firstName} ${employee.lastName}`,
          email: employee.email,
          thisWeekHours: Math.round(thisWeekHours * 100) / 100,
          thisMonthHours: Math.round(thisMonthHours * 100) / 100,
          todayHours: Math.round(todayHours * 100) / 100,
          isCurrentlyWorking,
          totalRecords: records.length,
          lastClockIn: todayRecords.length > 0 ? todayRecords[todayRecords.length - 1].clockInTime : null
        });
      }

      res.json(employeeAnalytics);
    } catch (error) {
      console.error("Employee analytics error:", error);
      res.status(500).json({ message: "Failed to get employee analytics" });
    }
  });

  // Get detailed employee time records for managers
  app.get("/api/analytics/employee/:id", requireAdmin, async (req, res) => {
    try {
      const employeeId = parseInt(req.params.id);
      const { period = 'week' } = req.query;

      // Get employee info
      const employee = await storage.getUserById(employeeId);
      if (!employee) {
        return res.status(404).json({ message: "Employee not found" });
      }

      // CRITICAL: Ensure the employee belongs to the same organization as the manager
      if (employee.organizationId !== req.user!.organizationId!) {
        return res.status(403).json({ message: "Access denied - employee not in your organization" });
      }

      let startDate: Date;
      let endDate: Date = new Date();

      switch (period) {
        case 'week':
          startDate = startOfWeek(new Date(), { weekStartsOn: 1 });
          endDate = endOfWeek(new Date(), { weekStartsOn: 1 });
          break;
        case 'month':
          startDate = startOfMonth(new Date());
          endDate = endOfMonth(new Date());
          break;
        case 'lastMonth':
          startDate = startOfMonth(subMonths(new Date(), 1));
          endDate = endOfMonth(subMonths(new Date(), 1));
          break;
        default:
          startDate = startOfWeek(new Date(), { weekStartsOn: 1 });
      }

      const records = await storage.getUserAttendanceRecords(employeeId, 100);

      const filteredRecords = records.filter(record => {
        const recordDate = new Date(record.date);
        return recordDate >= startDate && recordDate <= endDate;
      });

      // Group records by date and calculate daily totals
      const dailyGroups = new Map<string, any[]>();
      filteredRecords.forEach(record => {
        const dateKey = record.date;
        if (!dailyGroups.has(dateKey)) {
          dailyGroups.set(dateKey, []);
        }
        dailyGroups.get(dateKey)!.push(record);
      });

      // Calculate daily breakdown with proper grouping
      const MAX_SHIFT_SECONDS = 14 * 3600;
      const MAX_SHIFT_MS = 14 * 60 * 60 * 1000;
      const dailyBreakdown = Array.from(dailyGroups.entries()).map(([date, dayRecords]) => {
        let totalDaySeconds = 0;
        let isCurrentlyWorking = false;
        let hasAutoClockout = false;

        dayRecords.forEach(record => {
          if (record.clockOutTime) {
            const sessionSeconds = differenceInSeconds(new Date(record.clockOutTime), new Date(record.clockInTime));
            totalDaySeconds += sessionSeconds;
          } else {
            const elapsedMs = Date.now() - new Date(record.clockInTime).getTime();
            if (elapsedMs < MAX_SHIFT_MS) {
              isCurrentlyWorking = true;
              totalDaySeconds += Math.floor(elapsedMs / 1000);
            } else {
              totalDaySeconds += MAX_SHIFT_SECONDS;
            }
          }
          if (record.notes && record.notes.includes('Auto clocked out')) {
            hasAutoClockout = true;
          }
        });

        const hoursWorked = Math.floor(totalDaySeconds / 3600);
        const minutesWorked = Math.floor((totalDaySeconds % 3600) / 60);
        const secondsWorked = totalDaySeconds % 60;
        const totalHours = Math.round((hoursWorked + minutesWorked / 60 + secondsWorked / 3600) * 100) / 100;

        return {
          id: dayRecords[0].id,
          date,
          clockInTime: dayRecords[0].clockInTime,
          clockOutTime: dayRecords[dayRecords.length - 1].clockOutTime,
          hoursWorked,
          minutesWorked,
          secondsWorked,
          totalHours,
          workedSeconds: totalDaySeconds,
          isCurrentlyWorking,
          hasAutoClockout,
          sessionCount: dayRecords.length,
          notes: dayRecords.map(r => r.notes).filter(Boolean).join('; ') || null
        };
      });

      // Calculate totals from exact seconds so they match the daily rows
      const totalWorkedSeconds = dailyBreakdown.reduce((sum, day) => sum + day.workedSeconds, 0);
      const totalHours = totalWorkedSeconds / 3600;
      const totalWholeHours = Math.floor(totalWorkedSeconds / 3600);
      const totalMinutes = Math.floor((totalWorkedSeconds % 3600) / 60);
      const totalSeconds = totalWorkedSeconds % 60;

      res.json({
        employee: {
          id: employee.id,
          name: `${employee.firstName} ${employee.lastName}`,
          email: employee.email
        },
        period,
        startDate: format(startDate, 'yyyy-MM-dd'),
        endDate: format(endDate, 'yyyy-MM-dd'),
        summary: {
          totalHours: Math.round(totalHours * 100) / 100,
          totalWholeHours,
          totalMinutes,
          totalSeconds,
          totalDays: dailyBreakdown.length,
          averageHoursPerDay: dailyBreakdown.length > 0 ? Math.round((totalHours / dailyBreakdown.length) * 100) / 100 : 0
        },
        dailyRecords: dailyBreakdown.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      });
    } catch (error) {
      console.error("Employee detail analytics error:", error);
      res.status(500).json({ message: "Failed to get employee details" });
    }
  });

  // Get personal analytics for employees
  app.get("/api/analytics/personal", requireAuth, async (req, res) => {
    try {
      const { period = 'week' } = req.query;

      let startDate: Date;
      let endDate: Date = new Date();

      switch (period) {
        case 'week':
          startDate = startOfWeek(new Date(), { weekStartsOn: 1 });
          endDate = endOfWeek(new Date(), { weekStartsOn: 1 });
          break;
        case 'month':
          startDate = startOfMonth(new Date());
          endDate = endOfMonth(new Date());
          break;
        case 'lastMonth':
          startDate = startOfMonth(subMonths(new Date(), 1));
          endDate = endOfMonth(subMonths(new Date(), 1));
          break;
        default:
          startDate = startOfWeek(new Date(), { weekStartsOn: 1 });
      }

      const records = await storage.getUserAttendanceRecords(req.user!.id, 100);

      const filteredRecords = records.filter(record => {
        const recordDate = new Date(record.date);
        return recordDate >= startDate && recordDate <= endDate;
      });

      // Group records by date and calculate daily totals
      const dailyGroups = new Map<string, any[]>();
      filteredRecords.forEach(record => {
        const dateKey = record.date;
        if (!dailyGroups.has(dateKey)) {
          dailyGroups.set(dateKey, []);
        }
        dailyGroups.get(dateKey)!.push(record);
      });

      // Calculate daily breakdown with proper grouping
      const MAX_SHIFT_SECONDS = 14 * 3600;
      const MAX_SHIFT_MS = 14 * 60 * 60 * 1000;

      const dailyBreakdown = Array.from(dailyGroups.entries()).map(([date, dayRecords]) => {
        let totalDaySeconds = 0;
        let isCurrentlyWorking = false;
        let hasAutoClockout = false;
        let clockInTimes: string[] = [];
        let clockOutTimes: string[] = [];

        dayRecords.forEach(record => {
          // Send raw ISO times — client formats in local timezone
          clockInTimes.push(new Date(record.clockInTime).toISOString());

          if (record.clockOutTime) {
            clockOutTimes.push(new Date(record.clockOutTime).toISOString());
            const sessionSeconds = differenceInSeconds(new Date(record.clockOutTime), new Date(record.clockInTime));
            totalDaySeconds += sessionSeconds;
          } else {
            // Open record — cap at MAX_SHIFT_HOURS
            const elapsedMs = Date.now() - new Date(record.clockInTime).getTime();
            if (elapsedMs < MAX_SHIFT_MS) {
              isCurrentlyWorking = true;
              totalDaySeconds += Math.floor(elapsedMs / 1000);
            } else {
              // Stale open record — count at most MAX_SHIFT_HOURS
              totalDaySeconds += MAX_SHIFT_SECONDS;
            }
          }

          // Flag auto-clockout notes
          if (record.notes && record.notes.includes('Auto clocked out')) {
            hasAutoClockout = true;
          }
        });

        const hoursWorked = Math.floor(totalDaySeconds / 3600);
        const minutesWorked = Math.floor((totalDaySeconds % 3600) / 60);
        const secondsWorked = totalDaySeconds % 60;
        const totalHours = Math.round((hoursWorked + minutesWorked / 60 + secondsWorked / 3600) * 100) / 100;

        return {
          id: dayRecords[0].id,
          date,
          clockInTime: dayRecords[0].clockInTime,
          clockOutTime: dayRecords[dayRecords.length - 1].clockOutTime,
          hoursWorked,
          minutesWorked,
          secondsWorked,
          totalHours,
          workedSeconds: totalDaySeconds,
          // Each clock-in/clock-out pair, earliest first (a day can have several, e.g. around a break)
          sessions: dayRecords
            .map((r) => ({
              in: new Date(r.clockInTime).toISOString(),
              out: r.clockOutTime ? new Date(r.clockOutTime).toISOString() : null,
            }))
            .sort((a, b) => a.in.localeCompare(b.in)),
          isCurrentlyWorking,
          hasAutoClockout,
          clockInFormatted: clockInTimes.join(', '),
          clockOutFormatted: clockOutTimes.length > 0 ? clockOutTimes.join(', ') : null,
          dateFormatted: format(new Date(date), 'EEE d MMM yyyy'),
          sessionCount: dayRecords.length,
          notes: dayRecords.map(r => r.notes).filter(Boolean).join('; ') || null
        };
      });

      // Calculate totals — Days Worked = distinct dates with closed or valid-open records
      // Sum exact seconds (not the rounded per-day hours) so the total matches the daily rows
      const totalWorkedSeconds = dailyBreakdown.reduce((sum, day) => sum + day.workedSeconds, 0);
      const totalHours = totalWorkedSeconds / 3600;
      const totalWholeHours = Math.floor(totalWorkedSeconds / 3600);
      const totalMinutes = Math.floor((totalWorkedSeconds % 3600) / 60);
      const totalSeconds = totalWorkedSeconds % 60;

      // "Days worked" = days with closed records or valid in-progress sessions
      const daysWorked = dailyBreakdown.filter(d =>
        d.clockOutTime || d.isCurrentlyWorking
      ).length;

      // Use getActiveAttendanceRecord for global "currently working" status
      const activeRecord = await storage.getActiveAttendanceRecord(req.user!.id);
      const globalIsWorking = !!activeRecord
        && (Date.now() - new Date(activeRecord.clockInTime).getTime()) < MAX_SHIFT_MS;

      res.json({
        period,
        startDate: format(startDate, 'yyyy-MM-dd'),
        endDate: format(endDate, 'yyyy-MM-dd'),
        summary: {
          totalHours: Math.round(totalHours * 100) / 100,
          totalWholeHours,
          totalMinutes,
          totalSeconds,
          totalDays: daysWorked || dailyBreakdown.length,
          averageHoursPerDay: daysWorked > 0 ? Math.round((totalHours / daysWorked) * 100) / 100 : 0,
          isCurrentlyWorking: globalIsWorking,
          currentSessionStart: activeRecord?.clockInTime || null
        },
        dailyRecords: dailyBreakdown.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      });
    } catch (error) {
      console.error("Personal analytics error:", error);
      res.status(500).json({ message: "Failed to get personal analytics" });
    }
  });

  app.get("/api/attendance/today", requireAuth, async (req, res) => {
    try {
      const today = await todayKeyForOrg(req.user!.organizationId);

      // Get all records for today
      const records = await storage.getUserAttendanceRecords(req.user!.id, 10);
      const todayRecords = records.filter(record => record.date === today);

      // Single source of truth: find ANY open record regardless of date
      const activeRecord = await storage.getActiveAttendanceRecord(req.user!.id);

      // An open record older than MAX_SHIFT_HOURS is a forgotten clock-out, not "working"
      const MAX_SHIFT_MS = 14 * 60 * 60 * 1000;
      const isActiveValid = activeRecord
        ? (Date.now() - new Date(activeRecord.clockInTime).getTime()) < MAX_SHIFT_MS
        : false;

      res.json({
        record: todayRecords[0] || null,
        records: todayRecords,
        activeRecord: activeRecord || null,
        isClockedIn: !!activeRecord && isActiveValid,
        hasForgottenClockOut: !!activeRecord && !isActiveValid
      });
    } catch (error) {
      console.error("Get today attendance error:", error);
      res.status(500).json({ message: "Failed to get today's attendance" });
    }
  });

  // Employee management (admin only)
  app.get("/api/employees", requireAuth, async (req, res) => {
    try {
      // Check if user is manager or admin
      if (req.user!.role !== 'admin') {
        return res.status(403).json({ message: "Manager access required" });
      }

      // Get all users from the same organization for managers/admins to see
      const allUsers = await storage.getAllUsers(req.user!.organizationId!);

      // Remove passwords from response
      res.json(allUsers.map(toSafeUser));
    } catch (error) {
      console.error("Get employees error:", error);
      res.status(500).json({ message: "Failed to get employees" });
    }
  });

  app.post("/api/employees", requireAuth, async (req, res) => {
    try {
      // Check if user is manager or admin
      if (req.user!.role !== 'admin') {
        return res.status(403).json({ message: "Manager access required" });
      }

      const parsed = z
        .object({
          firstName: z.string().trim().min(1, "First name is required"),
          lastName: z.string().trim().min(1, "Last name is required"),
          email: z.string().trim().email("Enter a valid email address"),
          role: z.enum(["employee", "admin"]).optional(),
          sendEmail: z.boolean().optional(),
        })
        .safeParse(req.body ?? {});
      if (!parsed.success) {
        return res.status(400).json({ message: parsed.error.errors[0]?.message || "First name, last name and email are required" });
      }
      const { firstName, lastName, role = "employee", sendEmail = true } = parsed.data;
      const email = parsed.data.email.toLowerCase();
      const organizationId = req.user!.organizationId!;

      // Check if user already exists in this organization
      const existingUser = await storage.getUserByEmail(email, organizationId);
      if (existingUser) {
        return res.status(400).json({ message: "Someone with this email is already in your organisation" });
      }

      // One-time temporary password: emailed to the employee (if chosen) and shown to the admin once.
      const defaultPassword = generateTempPassword();
      const hashedPassword = await hashPassword(defaultPassword);

      const newUser = await storage.createUser({
        firstName,
        lastName,
        email,
        password: hashedPassword,
        role,
        organizationId,
        isActive: true,
        faceImageUrl: null,
        faceEmbedding: null
      });

      if (role === "employee") syncBillingQuantity(organizationId).catch(console.error);

      // Staff sign in on the organisation's own page; admins use the main sign-in page.
      const org = await storage.getOrganization(organizationId);
      const baseUrl = process.env.APP_URL || `${req.protocol}://${req.get("host")}`;
      const loginUrl = role === "employee" && org ? `${baseUrl}/org/${org.slug}` : `${baseUrl}/login`;

      let emailSent = false;
      if (sendEmail) {
        const sent = await sendEmployeeWelcomeEmail({
          to: email,
          firstName,
          organisationName: org?.name ?? "Your organisation",
          adminName: [req.user!.firstName, req.user!.lastName].filter(Boolean).join(" ") || "Your administrator",
          tempPassword: defaultPassword,
          loginUrl,
        });
        emailSent = sent.ok;
      }

      res.json({
        message: "Employee created successfully",
        user: toSafeUser(newUser),
        defaultPassword,
        loginUrl,
        emailSent,
        note: "Employee can change password after first login"
      });
    } catch (error) {
      console.error("Create employee error:", error);
      res.status(500).json({ message: "Failed to create employee" });
    }
  });

  // Deactivate / reactivate an employee. Deactivating keeps attendance history,
  // blocks sign-in, frees the billed seat and wipes face + PIN data.
  app.patch("/api/employees/:id", requireAdmin, async (req, res) => {
    try {
      const employeeId = parseInt(req.params.id, 10);
      const { isActive } = z.object({ isActive: z.boolean() }).parse(req.body ?? {});
      const employee = await storage.getUser(employeeId);
      if (!employee || employee.organizationId !== req.user!.organizationId) {
        return res.status(404).json({ message: "Employee not found" });
      }
      if (employee.id === req.user!.id) return res.status(400).json({ message: "You can't deactivate your own account" });
      if (employee.role === "admin") return res.status(403).json({ message: "Admin accounts can't be deactivated here" });

      const updated = isActive ? await storage.reactivateUser(employeeId) : await storage.deactivateUser(employeeId);
      syncBillingQuantity(req.user!.organizationId!).catch(console.error);
      console.log(`Employee ${employee.email} ${isActive ? "reactivated" : "deactivated"} by ${req.user!.email}`);
      res.json(toSafeUser(updated));
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ message: "isActive must be true or false" });
      console.error("Employee status error:", error);
      res.status(500).json({ message: "Failed to update employee" });
    }
  });

  // Permanently delete an employee and everything that references them.
  app.delete("/api/employees/:id", requireAdmin, async (req, res) => {
    try {
      const employeeId = parseInt(req.params.id, 10);
      const employee = await storage.getUser(employeeId);
      if (!employee || employee.organizationId !== req.user!.organizationId) {
        return res.status(404).json({ message: "Employee not found" });
      }
      if (employee.id === req.user!.id) return res.status(400).json({ message: "You can't delete your own account" });
      if (employee.role === "admin") return res.status(403).json({ message: "Admin accounts can't be deleted here" });

      await storage.deleteUserCascade(employeeId);
      syncBillingQuantity(req.user!.organizationId!).catch(console.error);
      console.log(`Employee ${employee.email} permanently deleted by ${req.user!.email}`);
      res.json({ message: "Employee deleted" });
    } catch (error) {
      console.error("Delete employee error:", error);
      res.status(500).json({ message: "Failed to delete employee" });
    }
  });

  // Employee invitation system
  app.post("/api/create-invitation", requireAuth, async (req, res) => {
    try {
      // Check if user is manager or admin
      if (req.user!.role !== 'admin') {
        return res.status(403).json({ message: "Manager or Admin access required" });
      }

      const { email, role } = req.body;

      if (role && !["employee", "admin"].includes(role)) {
        return res.status(400).json({ message: "Role must be employee or admin" });
      }

      // Check if user already exists in this organization
      const existingUser = await storage.getUserByEmail(email, req.user!.organizationId!);
      if (existingUser) {
        return res.status(400).json({ message: "User already exists in this organization" });
      }

      // Generate secure token
      const token = crypto.randomBytes(32).toString('hex');
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

      const invitation = await storage.createInvitation({
        organizationId: req.user!.organizationId!,
        email,
        role: role || "employee",
        invitedBy: req.user!.id,
        expiresAt,
        token
      });

      // Fire-and-forget: send invitation email (don't block the response)
      storage.getOrganization(req.user!.organizationId!).then((org) => {
        const inviterName = `${req.user!.firstName} ${req.user!.lastName}`;
        const organisationName = org?.name || "your organisation";
        sendInvitationEmail({
          to: email,
          inviterName,
          organisationName,
          token,
          role: role || "employee",
        }).catch(console.error);
      }).catch(console.error);

      res.json({
        ...invitation,
        invitationUrl: `${process.env.APP_URL || `${req.protocol}://${req.get("host")}`}/invite/${token}`
      });
    } catch (error) {
      console.error("Create invitation error:", error);
      res.status(500).json({ message: "Failed to create invitation" });
    }
  });

  app.get("/api/invitations", requireAuth, async (req, res) => {
    try {
      // Check if user is manager or admin
      if (req.user!.role !== 'admin') {
        return res.status(403).json({ message: "Manager or Admin access required" });
      }

      const invitations = await storage.getActiveInvitations(req.user!.organizationId!);
      res.json(invitations);
    } catch (error) {
      console.error("Get invitations error:", error);
      res.status(500).json({ message: "Failed to get invitations" });
    }
  });

  // ── Public: look up an invitation by token (for the /invite/:token page) ──
  app.get("/api/invitations/by-token/:token", async (req, res) => {
    try {
      const invitation = await storage.getInvitationByToken(req.params.token);
      if (!invitation) return res.status(404).json({ message: "Invitation not found" });
      const org = await storage.getOrganization(invitation.organizationId);
      const inviter = invitation.invitedBy ? await storage.getUser(invitation.invitedBy) : undefined;
      res.json({
        email: invitation.email,
        role: invitation.role ?? "employee",
        organisation: org ? publicOrg(org) : null,
        invitedBy: inviter ? `${inviter.firstName} ${inviter.lastName}` : null,
        expired: new Date() > new Date(invitation.expiresAt),
        used: !!invitation.used,
      });
    } catch (error) {
      console.error("Invitation lookup error:", error);
      res.status(500).json({ message: "Failed to look up invitation" });
    }
  });

  app.post("/api/register-with-token", async (req, res) => {
    try {
      const { token, firstName, lastName, password } = req.body as Record<string, string>;
      if (!token || !firstName?.trim() || !lastName?.trim() || !password) {
        return res.status(400).json({ message: "Name and password are required" });
      }
      if (password.length < 8) {
        return res.status(400).json({ message: "Password must be at least 8 characters" });
      }

      const invitation = await storage.getInvitationByToken(token);
      if (!invitation || invitation.used) {
        return res.status(400).json({ message: "Invalid or already-used invitation" });
      }
      if (new Date() > new Date(invitation.expiresAt)) {
        return res.status(400).json({ message: "Invitation has expired" });
      }

      const existingUser = await storage.getUserByEmail(invitation.email, invitation.organizationId);
      if (existingUser) {
        return res.status(400).json({ message: "An account with this email already exists in this organisation" });
      }

      const hashedPassword = await hashPassword(password);
      const role = invitation.role === "admin" ? "admin" : "employee";
      const user = await storage.createUser({
        email: invitation.email,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        password: hashedPassword,
        role,
        organizationId: invitation.organizationId,
        isActive: true,
      });

      await storage.markInvitationUsed(invitation.id);
      if (role === "employee") syncBillingQuantity(invitation.organizationId).catch(console.error);

      (req.session as any).userId = user.id;
      res.json(toSafeUser(user));
    } catch (error) {
      console.error("Register with token error:", error);
      res.status(400).json({ message: "Registration failed" });
    }
  });

  // Developer authentication route
  // Organization lookup by slug (safe — does not enumerate orgs)
  app.get("/api/org/by-slug/:slug", async (req, res) => {
    try {
      const orgs = await storage.getAllOrganizations();
      const org = orgs.find(o => (o as any).slug === req.params.slug || o.domain === req.params.slug);
      if (!org) {
        return res.status(404).json({ message: "Organisation not found" });
      }
      // Return only safe public fields
      res.json({ id: org.id, name: org.name });
    } catch (error) {
      console.error("Org lookup error:", error);
      res.status(500).json({ message: "Failed to look up organisation" });
    }
  });

  const httpServer = createServer(app);
  return httpServer;
}
