import type { Express, Request, Response } from "express";
import type Stripe from "stripe";
import type { Organization } from "@shared/schema";
import { z } from "zod";
import { requireAuth, requireAdmin } from "../auth";
import { storage } from "../storage";
import { computeBillingStatus, createCheckoutSession, createPortalSession, syncSubscriptionFromStripe, takeSubscription } from "../lib/billing";
import { WEBHOOK_PATH, tillThatSent } from "../lib/stripe";
import { sendPaymentFailedEmail, sendTrialEndingEmail } from "../lib/email";
import { syncBillingQuantity } from "../jobs/sync-billing-quantity";
import { baseUrlFor } from "../lib/public-org";
import { RateLimiter } from "../lib/rate-limiter";

export function registerBillingRoutes(app: Express) {
  // ── Checkout: add a card / subscribe ──
  app.post("/api/billing/checkout-session", requireAuth, requireAdmin, async (req: Request, res: Response) => {
    try {
      const orgId = req.user!.organizationId;
      if (!orgId) return res.status(400).json({ message: "No organisation" });
      const { priceType } = z.object({ priceType: z.enum(["monthly", "annual"]).default("monthly") }).parse(req.body ?? {});
      const org = await storage.getOrganization(orgId);
      if (!org) return res.status(404).json({ message: "Organisation not found" });

      const url = await createCheckoutSession({ org, admin: req.user!, plan: priceType, baseUrl: baseUrlFor(req) });
      if (!url) return res.status(503).json({ message: "There's nothing to pay at the moment" });
      res.json({ url });
    } catch (error: any) {
      console.error("Checkout session error:", error);
      res.status(500).json({ message: error?.message || "Failed to create checkout session" });
    }
  });

  // ── What Stripe tells us. Anyone can post here, so nothing in the message is believed: only its number is used,
  //    to ask Stripe what really happened. That's also why one key is enough, without a second secret for this. ──
  app.post(WEBHOOK_PATH, async (req: Request, res: Response) => {
    try {
      let message: { id?: unknown; livemode?: unknown } = {};
      try { message = JSON.parse(String((req as any).rawBody ?? "")) ?? {}; } catch { /* nonsense: turned away below */ }
      const id = message.id;
      if (typeof id !== "string" || !/^evt_\w{1,64}$/.test(id)) return res.status(400).json({ message: "That isn't from Stripe" });
      const till = tillThatSent(message);
      if (!till) return res.status(503).json({ message: "Stripe isn't set up here" });
      if (await storage.getWebhookEvent(id)) return res.json({ received: true, message: "Already processed" });
      const guesses = RateLimiter.getStatus("strangers", undefined, req.ip);
      if (guesses?.blockUntil && Date.now() < guesses.blockUntil) return res.status(429).json({ message: "Too many messages Stripe doesn't know about" });

      let event;
      try {
        event = await (await till.stripe()).events.retrieve(id);
      } catch (error: any) {
        if (error?.statusCode !== 404) throw error;
        await RateLimiter.checkLimit("strangers", undefined, req.ip);
        return res.status(400).json({ message: "Stripe doesn't know about that" });
      }

      // Messages can arrive late or out of order, and a £0 invoice for the free month counts as "paid", so they only say
      // which subscription to look at. What it looks like now always comes from Stripe.
      const subId = subscriptionOf(event);
      const taken = subId ? await takeSubscription(till, subId) : null;
      if (taken?.org.kind === "customer") {
        if (event.type === "customer.subscription.trial_will_end" && !taken.copy.cancelAtPeriodEnd) await notifyAdmins(taken.org, "trial_ending", taken.sub);
        if (event.type === "invoice.payment_failed" && ((event.data.object as any).attempt_count ?? 1) === 1) await notifyAdmins(taken.org, "payment_failed");
      }

      await storage.createWebhookEvent({ stripeEventId: event.id, eventType: event.type });
      res.json({ received: true });
    } catch (error) {
      console.error("Webhook error:", error);
      res.status(500).json({ message: "Webhook processing failed" });
    }
  });

  // ── Customer portal (manage card, invoices, cancel, switch plan) ──
  app.post("/api/billing/portal-session", requireAuth, requireAdmin, async (req: Request, res: Response) => {
    try {
      const org = await storage.getOrganization(req.user!.organizationId!);
      if (!org) return res.status(400).json({ message: "No organisation" });
      // ?billing=portal makes the app re-read the subscription when they come back (cancel, plan switch, new card)
      const url = await createPortalSession(org, `${baseUrlFor(req)}/?billing=portal`);
      if (!url) return res.status(404).json({ message: "No billing account yet. Add a card first." });
      res.json({ url });
    } catch (error) {
      console.error("Portal session error:", error);
      res.status(500).json({ message: "Failed to open the billing portal" });
    }
  });

  // ── Status (used by the gate, the admin banner and the Billing tab) ──
  app.get("/api/billing/status", requireAuth, async (req: Request, res: Response) => {
    try {
      const org = await storage.getOrganization(req.user!.organizationId!);
      if (!org) return res.json({ isActive: false, reason: "org_not_found" });
      res.json(await computeBillingStatus(org));
    } catch (error) {
      console.error("Billing status error:", error);
      res.status(500).json({ message: "Failed to get billing status" });
    }
  });

  // ── Manual sync from Stripe ──
  app.post("/api/billing/sync", requireAuth, requireAdmin, async (req: Request, res: Response) => {
    try {
      const org = await storage.getOrganization(req.user!.organizationId!);
      if (!org) return res.status(400).json({ message: "No organisation" });
      const sub = await syncSubscriptionFromStripe(org, true);
      // The card page can't ask for nobody, so a business that hasn't added its team yet starts with one too many
      await syncBillingQuantity(org.id);
      res.json({ synced: !!sub, status: sub?.status ?? null });
    } catch (error) {
      console.error("Billing sync error:", error);
      res.status(500).json({ message: "Failed to sync billing" });
    }
  });
}

/** The subscription an event is about, if any. */
function subscriptionOf(event: { type: string; data: { object: unknown } }): string | null {
  const o = event.data.object as any;
  if (event.type.startsWith("customer.subscription.")) return o.id;
  if (event.type === "checkout.session.completed") return typeof o.subscription === "string" ? o.subscription : o.subscription?.id ?? null;
  if (event.type.startsWith("invoice.")) return invoiceSubscriptionId(o);
  return null;
}

/** invoice.subscription moved under invoice.parent.subscription_details in newer API versions. */
function invoiceSubscriptionId(invoice: any): string | null {
  const direct = invoice.subscription;
  if (typeof direct === "string") return direct;
  if (direct?.id) return direct.id;
  const nested = invoice.parent?.subscription_details?.subscription;
  if (typeof nested === "string") return nested;
  if (nested?.id) return nested.id;
  return null;
}

async function notifyAdmins(org: Organization, kind: "trial_ending" | "payment_failed", sub?: Stripe.Subscription) {
  try {
    const admins = await storage.getOrganizationAdmins(org.id);
    const seats = await storage.getActiveEmployeeCount(org.id);
    const plan = sub?.items.data[0]?.price.recurring?.interval === "year" ? "annual" : "monthly";
    for (const admin of admins) {
      const to = { to: admin.email, firstName: admin.firstName, organisationName: org.name };
      if (kind === "trial_ending") await sendTrialEndingEmail({ ...to, seats, plan, trialEndsAt: sub?.trial_end ? new Date(sub.trial_end * 1000) : null });
      else await sendPaymentFailedEmail(to);
    }
  } catch (e) {
    console.error(`[billing] Failed to notify admins (${kind}):`, e);
  }
}
