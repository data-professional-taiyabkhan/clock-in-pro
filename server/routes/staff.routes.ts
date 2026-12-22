import type { Express, Request, Response } from "express";
import { z } from "zod";
import { hashPassword, requireAdmin, signIn } from "../auth";
import { storage } from "../storage";
import { syncBillingQuantity } from "../jobs/sync-billing-quantity";
import { sendSetupEmail } from "../lib/email";
import { baseUrlFor, publicOrg } from "../lib/public-org";
import { NO_PASSWORD, toSafeUser } from "../lib/safe-user";
import { closeSetupLinks, createSetupLink, readSetupLink } from "../lib/setup-links";
import { sendResetLink } from "./password.routes";

const name = (what: string) => z.string().trim().min(1, `Enter their ${what}`).max(60, "That name is too long");
const email = z.string().trim().toLowerCase().email("Check their email address");
const siteIds = z.array(z.number().int().positive()).max(50);

const newStaff = z.object({
  firstName: name("first name"),
  lastName: name("last name"),
  email,
  role: z.enum(["employee", "admin"]).default("employee"),
  locationIds: siteIds.default([]),
  sendEmail: z.boolean().default(true),
});
const staffChanges = z.object({
  firstName: name("first name").optional(),
  lastName: name("last name").optional(),
  email: email.optional(),
  isActive: z.boolean().optional(),
  locationIds: siteIds.optional(),
});

const problem = (res: Response, error: unknown, message: string) => {
  if (error instanceof z.ZodError) return res.status(400).json({ message: error.errors[0]?.message || message });
  console.error(`${message}:`, error);
  return res.status(500).json({ message });
};

/** Someone at the admin's own workplace, or nothing. */
async function colleague(req: Request) {
  const id = Number(req.params.id);
  const user = Number.isInteger(id) ? await storage.getUser(id) : undefined;
  return user && user.organizationId === req.user!.organizationId ? user : undefined;
}

async function sendLink(req: Request, userId: number, byEmail: boolean) {
  const user = (await storage.getUser(userId))!;
  const org = await storage.getOrganization(user.organizationId!);
  const setupUrl = await createSetupLink(user.id, baseUrlFor(req));
  let emailSent = false;
  if (byEmail) {
    const sent = await sendSetupEmail({
      to: user.email,
      firstName: user.firstName,
      organisationName: org?.name ?? "your workplace",
      adminName: `${req.user!.firstName} ${req.user!.lastName}`.trim(),
      asAdmin: user.role === "admin",
      setupUrl,
    });
    emailSent = sent.ok;
  }
  return { setupUrl, emailSent };
}

export function registerStaffRoutes(app: Express) {
  app.get("/api/employees", requireAdmin, async (req, res) => {
    try {
      res.json((await storage.getAllUsers(req.user!.organizationId!)).map(toSafeUser));
    } catch (error) {
      problem(res, error, "Couldn't load your staff");
    }
  });

  // ── Add someone. They choose their own password from the set-up link, so there is no temporary one to pass on. ──
  app.post("/api/employees", requireAdmin, async (req, res) => {
    try {
      const { sendEmail, locationIds, ...person } = newStaff.parse(req.body ?? {});
      const organizationId = req.user!.organizationId!;
      if (await storage.getUserByEmail(person.email, organizationId)) {
        return res.status(400).json({ message: "Someone with that email is already on your team" });
      }
      const user = await storage.createUser({ ...person, password: NO_PASSWORD, organizationId, isActive: true, faceImageUrl: null, faceEmbedding: null });
      if (locationIds.length) await storage.setEmployeeLocations(organizationId, user.id, locationIds, req.user!.id);
      if (user.role === "employee") syncBillingQuantity(organizationId).catch(console.error);
      res.json({ user: toSafeUser(user), ...(await sendLink(req, user.id, sendEmail)) });
    } catch (error) {
      problem(res, error, "Couldn't add them");
    }
  });

  // ── A new set-up link, for someone who hasn't set up yet ──
  app.post("/api/employees/:id/setup-link", requireAdmin, async (req, res) => {
    try {
      const user = await colleague(req);
      if (!user || !user.isActive) return res.status(404).json({ message: "We couldn't find that person" });
      // Once they have a password, a link that sets a new one goes to their own inbox, never to the manager's screen.
      if (user.password !== NO_PASSWORD) return res.status(400).json({ message: `${user.firstName} has already set up. Send them a password reset instead.` });
      res.json(await sendLink(req, user.id, req.body?.sendEmail === true));
    } catch (error) {
      problem(res, error, "Couldn't make a set-up link");
    }
  });

  app.post("/api/employees/:id/password-reset", requireAdmin, async (req, res) => {
    try {
      const user = await colleague(req);
      if (!user || !user.isActive || user.password === NO_PASSWORD) return res.status(404).json({ message: "We couldn't find that person" });
      const sent = await sendResetLink(user);
      if (!sent) return res.status(502).json({ message: "The email didn't go out. Try again in a few minutes." });
      res.json({ message: `Sent to ${user.email}` });
    } catch (error) {
      problem(res, error, "Couldn't send the email");
    }
  });

  // ── Change someone's details or sites, or stop / restart their account.
  //    Stopping it keeps their hours, frees the billed seat, and wipes their face and PIN. ──
  app.patch("/api/employees/:id", requireAdmin, async (req, res) => {
    try {
      const changes = staffChanges.parse(req.body ?? {});
      let user = await colleague(req);
      if (!user) return res.status(404).json({ message: "We couldn't find that person" });
      const organizationId = req.user!.organizationId!;

      if (changes.email && changes.email !== user.email) {
        const taken = await storage.getUserByEmail(changes.email, organizationId);
        if (taken && taken.id !== user.id) return res.status(400).json({ message: "Someone with that email is already on your team" });
      }
      if (changes.isActive !== undefined && changes.isActive !== user.isActive) {
        if (user.id === req.user!.id) return res.status(400).json({ message: "You can't stop your own account" });
        if (user.role === "admin") return res.status(403).json({ message: "Manager accounts can't be stopped here" });
        user = changes.isActive ? await storage.reactivateUser(user.id) : await storage.deactivateUser(user.id);
        syncBillingQuantity(organizationId).catch(console.error);
      }
      const { firstName, lastName, email: newEmail } = changes;
      if (firstName || lastName || newEmail) {
        user = await storage.updateUserDetails(user.id, { ...(firstName && { firstName }), ...(lastName && { lastName }), ...(newEmail && { email: newEmail }) });
      }
      if (changes.locationIds) await storage.setEmployeeLocations(organizationId, user.id, changes.locationIds, req.user!.id);
      res.json(toSafeUser(user));
    } catch (error) {
      problem(res, error, "Couldn't save that");
    }
  });

  app.delete("/api/employees/:id", requireAdmin, async (req, res) => {
    try {
      const user = await colleague(req);
      if (!user) return res.status(404).json({ message: "We couldn't find that person" });
      if (user.id === req.user!.id) return res.status(400).json({ message: "You can't delete your own account" });
      if (user.role === "admin") return res.status(403).json({ message: "Manager accounts can't be deleted here" });
      await storage.deleteUserCascade(user.id);
      syncBillingQuantity(req.user!.organizationId!).catch(console.error);
      res.json({ message: "Deleted" });
    } catch (error) {
      problem(res, error, "Couldn't delete them");
    }
  });

  // ── Public: what a set-up link opens ──
  app.get("/api/setup/:token", async (req, res) => {
    try {
      const link = await readSetupLink(req.params.token);
      if (link.state === "unknown") return res.status(404).json({ state: "unknown" });
      res.json({
        state: link.state,
        firstName: link.user.firstName,
        email: link.user.email,
        role: link.user.role,
        organisation: link.org ? publicOrg(link.org) : null,
      });
    } catch (error) {
      problem(res, error, "Couldn't open that link");
    }
  });

  app.post("/api/setup/:token", async (req, res) => {
    try {
      const { password } = z.object({ password: z.string().min(8, "Use at least 8 characters").max(200) }).parse(req.body ?? {});
      const link = await readSetupLink(req.params.token);
      if (link.state === "unknown") return res.status(404).json({ message: "That link isn't right. Ask your manager for a new one." });
      if (link.state === "done") return res.status(409).json({ message: "You've already set up. Sign in with your password." });
      if (link.state === "expired") return res.status(410).json({ message: "That link has run out. Ask your manager for a new one." });
      const user = await storage.updateUserPassword(link.user.id, await hashPassword(password));
      await closeSetupLinks(user.id);
      await signIn(req, user.id);
      res.json(toSafeUser(user));
    } catch (error) {
      problem(res, error, "Couldn't save your password");
    }
  });
}
