import type { Express } from "express";
import { createServer, type Server } from "http";
import { z } from "zod";
import {
  organizationBrandingSchema, organizationSettingsSchema, resendEmailCodeSchema, signupSchema, verifyEmailCodeSchema, type Organization,
} from "@shared/schema";
import { comparePasswords, hashPassword, requireAdmin, requireAuth, signIn } from "./auth";
import { storage } from "./storage";
import { RateLimiter, createRateLimitMiddleware } from "./lib/rate-limiter";
import { sendLoginCodeEmail, sendSignupCodeEmail, type SendResult } from "./lib/email";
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
import { COMPANY } from "@shared/company";
import { TRIAL_DAYS, createCheckoutSession } from "./lib/billing";
import { publicOrg } from "./lib/public-org";
import { toSafeUser } from "./lib/safe-user";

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
        return res.status(401).json({ message: "That email and password don't match" });
      }
      if (!user.isActive) {
        return res.status(401).json({ message: "This account has been stopped. Speak to your manager." });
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

      await signIn(req, user.id);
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
      await signIn(req, user.id);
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

  app.post("/api/logout", (req, res) => {
    req.session?.destroy(() => {
      res.json({ message: "Logged out successfully" });
    });
  });

  // ── Public: organisation branding for the employee login page ──
  app.get("/api/org/:slug", async (req, res) => {
    try {
      const org = await storage.getOrganizationBySlug(req.params.slug);
      // A demo is only for whoever opened it: no page of ours should carry words a stranger typed
      if (!org || org.isActive === false || org.kind === "demo") return res.status(404).json({ message: "Organisation not found" });
      res.json(publicOrg(org));
    } catch {
      res.status(500).json({ message: "Server error" });
    }
  });

  // ── Public: the organisation's logo and photo. The address changes whenever they do, so phones can keep them for good. ──
  app.get("/api/org/:slug/:kind(logo|wallpaper)", async (req, res) => {
    try {
      const image = await storage.getOrganizationImage(req.params.slug, req.params.kind as "logo" | "wallpaper");
      const match = /^data:(image\/(?:png|jpe?g|webp|gif));base64,(.+)$/.exec(image ?? "");
      if (!match) return res.status(404).end();
      res.set({ "Content-Type": match[1], "Cache-Control": "public, max-age=31536000, immutable" }).send(Buffer.from(match[2], "base64"));
    } catch {
      res.status(500).end();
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
        return res.status(400).json({ message: "That sign-in link is taken. Try another." });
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
  //    then, once we charge for it, hands over to Stripe Checkout to save a card. ──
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
        return res.status(409).json({ message: "That sign-in link was taken in the meantime. Go back and choose another." });
      }
      if (await storage.getUserByEmail(pending.email)) {
        return res.status(409).json({ message: "An account with this email already exists. Sign in instead." });
      }

      const trialEnd = new Date();
      trialEnd.setDate(trialEnd.getDate() + TRIAL_DAYS);
      const org = await storage.createOrganization({
        name: pending.orgName,
        slug: pending.slug,
        // The code went to our own inbox, so it's us
        kind: pending.email === COMPANY.email ? "own" : "customer",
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
      await signIn(req, adminUser.id);

      // Collect a card now so billing starts automatically on day 31. No card while it's free for everyone.
      // If Stripe is not configured (local dev) or errors, signup still succeeds.
      let checkoutUrl: string | null = null;
      try {
        const baseUrl = process.env.APP_URL || `${req.protocol}://${req.get("host")}`;
        if (org.kind === "customer") checkoutUrl = await createCheckoutSession({ org, admin: adminUser, plan: pending.plan ?? "monthly", baseUrl });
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

  /** What people who work there may see of their workplace. */
  const insideOrg = (org: Organization) => ({ ...publicOrg(org), latenessGraceMinutes: org.latenessGraceMinutes ?? 5, timezone: org.timezone ?? "Europe/London", breakRule: org.breakRule, trialEndsAt: org.trialEndsAt, demo: org.kind === "demo" });

  // Return the current user's organisation info
  app.get("/api/organization", requireAuth, async (req, res) => {
    try {
      if (!req.user) return res.status(401).json({ message: "Not authenticated" });
      if (!req.user!.organizationId!) return res.status(404).json({ message: "No organisation" });
      const org = await storage.getOrganization(req.user!.organizationId!);
      if (!org) return res.status(404).json({ message: "Organisation not found" });
      res.json(insideOrg(org));
    } catch {
      res.status(500).json({ message: "Server error" });
    }
  });

  // ── Admin: update branding of the employee login page ──
  app.put("/api/organization/branding", requireAdmin, async (req, res) => {
    try {
      // A picture that hasn't changed comes back as its address, not as a picture: leave it as it is
      const body = Object.fromEntries(Object.entries(req.body ?? {}).filter(([, v]) => !(typeof v === "string" && v.startsWith("/api/org/"))));
      const data = organizationBrandingSchema.parse(body);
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
      // A workplace that stops using faces has no reason to keep them
      if (data.faceCheck === false) await storage.clearFacesForOrganization(org.id);
      res.json(insideOrg(org));
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: error.errors[0]?.message || "Invalid settings", errors: error.errors });
      }
      console.error("Settings update error:", error);
      res.status(500).json({ message: "Failed to update settings" });
    }
  });

  // Password change route for all authenticated users
  app.post("/api/user/change-password", requireAuth, async (req, res) => {
    try {
      // Create a simplified schema that only requires currentPassword and newPassword
      const passwordChangeSchema = z.object({
        currentPassword: z.string().min(1, "Enter your current password"),
        newPassword: z.string().min(8, "Use at least 8 characters").max(200),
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
        return res.status(400).json({ message: "That isn't your current password" });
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
        return res.status(400).json({ message: error.errors[0]?.message || "Check what you typed" });
      }
      res.status(500).json({ message: "Failed to change password" });
    }
  });

  const httpServer = createServer(app);
  return httpServer;
}
