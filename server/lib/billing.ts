/**
 * Who pays, how much, and what happens when they don't. Shared by sign-up, the billing routes,
 * Stripe's messages, the entitlement middleware and the background jobs. The accounts themselves are in stripe.ts.
 *
 * Until CHARGING_FROM is set, Clock-In Pro is free: nobody is asked for a card and nothing runs out.
 * Once it's set, every business gets a free month. A card is saved at sign-up through Stripe Checkout,
 * so paying starts by itself on day 31. Managers are never counted.
 *
 * Our own workplace (kind "own") practises with pretend cards at any time, and is never stopped.
 */
import type Stripe from "stripe";
import { storage } from "../storage";
import type { Organization, Subscription, User } from "@shared/schema";
import { bill, inWords, type Plan } from "@shared/price";
import { canCharge, shelfOf, tillFor, type Till } from "./stripe";

export const TRIAL_DAYS = 30;
/** Subscription statuses that keep the organisation usable. past_due is tolerated while Stripe retries. */
export const ENTITLED_STATUSES = ["active", "trialing", "past_due"];

/** The day customers start paying, from the CHARGING_FROM setting (2027-03-01, say). See "Starting to charge" in the README. */
const CHARGING_FROM = ((day?: string) => {
  if (!day) return null;
  const date = new Date(`${day}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || isNaN(date.getTime())) {
    console.error(`[billing] CHARGING_FROM should be a date like 2027-03-01, not "${day}". Nobody is being charged.`);
    return null;
  }
  if (!canCharge()) {
    console.error("[billing] CHARGING_FROM is set, but there's no live Stripe key in STRIPE_LIVE_KEY. Nobody is being charged.");
    return null;
  }
  return date;
})(process.env.CHARGING_FROM?.trim());

export const chargingFrom = () => CHARGING_FROM;
export const isCharging = () => CHARGING_FROM !== null;

/** When this organisation's free time runs out: its own free month, but never before the day we start charging. */
export function freeUntil(org: Pick<Organization, "trialEndsAt">): Date | null {
  if (!CHARGING_FROM) return null;
  const own = org.trialEndsAt ? new Date(org.trialEndsAt) : CHARGING_FROM;
  return own > CHARGING_FROM ? own : CHARGING_FROM;
}

/** Where this workplace pays at the moment, or null while it doesn't have to. */
export function paysAt(org: Pick<Organization, "kind">): Till | null {
  return org.kind === "own" || isCharging() ? tillFor(org) : null;
}

export function trialDaysRemaining(trialEndsAt: Date | string | null | undefined): number {
  if (!trialEndsAt) return 0;
  return Math.max(0, Math.ceil((new Date(trialEndsAt).getTime() - Date.now()) / 86_400_000));
}

/** Get or create the Stripe customer for an organisation. */
async function ensureBillingCustomer(stripe: Stripe, org: Organization, admin: User): Promise<string> {
  const existing = await storage.getBillingCustomer(org.id);
  if (existing) return existing.stripeCustomerId;
  const customer = await stripe.customers.create({
    email: admin.email,
    name: org.name,
    metadata: { organisationId: String(org.id), slug: org.slug ?? "" },
  });
  await storage.createBillingCustomer({ organisationId: org.id, stripeCustomerId: customer.id, billingEmail: admin.email });
  return customer.id;
}

/**
 * Create a Checkout session that collects a card and starts a subscription, which takes its first payment
 * when the free month ends. Returns null while it's free for everyone, or when Stripe isn't set up (local development).
 */
export async function createCheckoutSession(opts: { org: Organization; admin: User; plan: Plan; baseUrl: string }): Promise<string | null> {
  const till = paysAt(opts.org);
  if (!till) return null;
  const [stripe, { prices }] = await Promise.all([till.stripe(), shelfOf(till)]);

  const customerId = await ensureBillingCustomer(stripe, opts.org, opts.admin);
  // Checkout requires quantity >= 1; the seat sync corrects it afterwards.
  const quantity = Math.max(1, await storage.getActiveEmployeeCount(opts.org.id));
  // Practice pays there and then, to show what a payment looks like
  const trialDays = till.practice && opts.org.kind === "own" ? 0 : trialDaysRemaining(freeUntil(opts.org));
  // Checkout needs at least one person, so say how it's really counted
  const message = opts.org.kind === "own"
    ? "This is practice, and no money moves. Use the card number 4242 4242 4242 4242, any date that's still to come and any three digits."
    : `You pay ${inWords(opts.plan)}, starting after your free month. Managers are free. The number updates by itself as people join and leave.`;

  const session = await stripe.checkout.sessions.create({
    customer: customerId,
    mode: "subscription",
    line_items: [{ price: prices[opts.plan], quantity }],
    // Cards, with Apple Pay and Google Pay. Left to choose, Stripe also offers Klarna, which costs us three times as much.
    payment_method_types: ["card"],
    payment_method_collection: "always",
    allow_promotion_codes: true,
    subscription_data: {
      metadata: { organisationId: String(opts.org.id) },
      ...(trialDays > 0
        ? {
            trial_period_days: trialDays,
            trial_settings: { end_behavior: { missing_payment_method: "cancel" } },
          }
        : {}),
    },
    custom_text: { submit: { message } },
    success_url: opts.org.kind === "own" ? `${opts.baseUrl}/settings?billing=practised#billing` : `${opts.baseUrl}/?billing=success`,
    cancel_url: opts.org.kind === "own" ? `${opts.baseUrl}/settings#billing` : `${opts.baseUrl}/?billing=cancelled`,
    metadata: { organisationId: String(opts.org.id) },
  });

  return session.url ?? null;
}

export async function createPortalSession(org: Organization, returnUrl: string): Promise<string | null> {
  const till = paysAt(org);
  const customer = till && (await storage.getBillingCustomer(org.id));
  if (!customer) return null;
  const [stripe, { portal }] = await Promise.all([till.stripe(), shelfOf(till)]);
  const session = await stripe.billingPortal.sessions.create({ customer: customer.stripeCustomerId, configuration: portal, return_url: returnUrl });
  return session.url;
}

// ── Subscription mirroring ────────────────────────────────────────────────

/** Stripe timestamps arrive as unix seconds; tolerate ms, ISO and Date too. */
export function safeDate(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  if (typeof val === "string") {
    const d = new Date(val);
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof val === "number") {
    const d = new Date(val < 1e12 ? val * 1000 : val);
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
}

/** Normalise the fields we mirror; current_period_end moved to items[0] in newer API versions. */
export function extractSubFields(sub: any) {
  const firstItem = sub.items?.data?.[0] ?? {};
  return {
    periodEnd: safeDate(sub.current_period_end ?? firstItem.current_period_end),
    trialEnd: safeDate(sub.trial_end),
    // The Stripe billing portal schedules cancellations with cancel_at (cancel_at_period_end stays false)
    cancelAtPeriodEnd: !!sub.cancel_at_period_end || (!!sub.cancel_at && sub.status !== "canceled"),
    priceId: (firstItem.price?.id || firstItem.plan?.id || "") as string,
    quantity: Number(firstItem.quantity ?? sub.quantity ?? 0),
    status: String(sub.status),
  };
}

/** Insert or update the local copy of a Stripe subscription. */
async function upsertSubscription(sub: any, orgId: number): Promise<Subscription> {
  const f = extractSubFields(sub);
  const data = {
    stripePriceId: f.priceId,
    status: f.status,
    currentPeriodEnd: f.periodEnd ?? new Date(),
    cancelAtPeriodEnd: f.cancelAtPeriodEnd,
    trialEndsAt: f.trialEnd,
    activeEmployeeQuantity: f.quantity,
  };
  const existing = await storage.getSubscriptionByStripeId(sub.id);
  if (existing) return storage.updateSubscription(sub.id, data);
  return storage.createSubscription({ organisationId: orgId, stripeSubscriptionId: sub.id, ...data });
}

/**
 * Copies a subscription Stripe has told us about, if it belongs to a workplace here that pays at that till.
 * The same Stripe account sells other things, and practice must never count as paying.
 */
export async function takeSubscription(till: Till, subscriptionId: string): Promise<{ org: Organization; copy: Subscription; sub: Stripe.Subscription } | null> {
  const sub = await (await till.stripe()).subscriptions.retrieve(subscriptionId);
  const customer = await storage.getBillingCustomerByStripeId(typeof sub.customer === "string" ? sub.customer : sub.customer.id);
  const org = customer && (await storage.getOrganization(customer.organisationId));
  if (!org || tillFor(org) !== till) return null;
  return { org, sub, copy: await upsertSubscription(sub, org.id) };
}

const lastSyncAt = new Map<number, number>();

/** Pull the latest subscription for an org from Stripe (throttled to once per 30s per org). */
export async function syncSubscriptionFromStripe(org: Organization, force = false): Promise<Subscription | null> {
  const till = paysAt(org);
  const customer = till && (await storage.getBillingCustomer(org.id));
  if (!customer) return null;
  const last = lastSyncAt.get(org.id) ?? 0;
  if (!force && Date.now() - last < 30_000) return (await storage.getSubscription(org.id)) ?? null;
  lastSyncAt.set(org.id, Date.now());

  const subs = await (await till.stripe()).subscriptions.list({ customer: customer.stripeCustomerId, status: "all", limit: 5 });
  if (!subs.data.length) return null;
  const best = subs.data.find((s) => ENTITLED_STATUSES.includes(s.status)) ?? subs.data[0];
  return upsertSubscription(best, org.id);
}

/** Monthly or yearly, from the price someone's on. Prices never change in Stripe, so each is only looked up once. */
const plans = new Map<string, Plan>();
async function planOf(till: Till, priceId: string): Promise<Plan> {
  const known = plans.get(priceId);
  if (known) return known;
  const { prices } = await shelfOf(till);
  const plan: Plan = priceId === prices.annual ? "annual" : priceId === prices.monthly ? "monthly"
    : (await (await till.stripe()).prices.retrieve(priceId)).recurring?.interval === "year" ? "annual" : "monthly";
  plans.set(priceId, plan);
  return plan;
}

// ── Entitlement + status ──────────────────────────────────────────────────

/** Cheap DB-only check used by the middleware on every request. */
export async function isEntitled(org: Organization): Promise<boolean> {
  if (org.kind !== "customer") return true;
  const until = freeUntil(org);
  if (!until || until > new Date()) return true;
  const sub = await storage.getSubscription(org.id);
  return !!sub && ENTITLED_STATUSES.includes(sub.status);
}

export type BillingReason = "free" | "trial_no_card" | "trial_with_card" | "subscription_active" | "payment_failed" | "subscription_required" | "org_not_found";

export interface BillingStatus {
  isActive: boolean;
  reason: BillingReason;
  /** Our own workplace, going through the motions with pretend cards. */
  practice: boolean;
  stripeConfigured: boolean;
  trialEndsAt: string | null;
  trialDaysRemaining: number;
  hasSubscription: boolean;
  paymentFailed: boolean;
  plan: Plan | null;
  activeEmployees: number;
  /** What the next payment comes to for today's team, in pence. */
  bill: number;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  subscriptionStatus: string | null;
}

export async function computeBillingStatus(org: Organization): Promise<BillingStatus> {
  const activeEmployees = await storage.getActiveEmployeeCount(org.id);
  const till = paysAt(org);
  const practice = org.kind === "own" && !!till;
  const base: BillingStatus = {
    isActive: true,
    reason: "free",
    practice,
    stripeConfigured: !!till,
    trialEndsAt: null,
    trialDaysRemaining: 0,
    hasSubscription: false,
    paymentFailed: false,
    plan: null,
    activeEmployees,
    bill: 0,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
    subscriptionStatus: null,
  };
  if (!isCharging() && !practice) return base;
  if (org.kind === "demo") return base;

  let sub = (await storage.getSubscription(org.id)) ?? null;
  // Re-read from Stripe when the local copy is missing, not entitled, or over an hour old,
  // so a cancellation or failed payment shows up even if one of Stripe's messages was missed.
  const stale = !!sub?.updatedAt && Date.now() - new Date(sub.updatedAt).getTime() > 60 * 60 * 1000;
  if (!sub || !ENTITLED_STATUSES.includes(sub.status) || stale) {
    try {
      const synced = await syncSubscriptionFromStripe(org);
      if (synced) sub = synced;
    } catch (e) {
      console.warn("[billing] Stripe sync fallback failed:", e);
    }
  }
  const has = !!sub && sub.status !== "canceled" && sub.status !== "incomplete_expired";
  if (practice && !has) return { ...base, subscriptionStatus: sub?.status ?? null };

  const until = freeUntil(org);
  const trialActive = !!until && until > new Date();
  const subEntitled = !!sub && ENTITLED_STATUSES.includes(sub.status);
  let plan: Plan = "monthly";
  try {
    if (sub && till) plan = await planOf(till, sub.stripePriceId);
  } catch (e) {
    console.warn("[billing] Couldn't look up the price someone's on:", e);
  }
  const trialEndsAt = sub?.trialEndsAt ?? until;

  let reason: BillingReason;
  if (sub?.status === "past_due") reason = "payment_failed";
  else if (sub?.status === "trialing") reason = "trial_with_card";
  else if (sub?.status === "active") reason = "subscription_active";
  else if (trialActive) reason = "trial_no_card";
  else reason = "subscription_required";

  return {
    ...base,
    isActive: practice || trialActive || subEntitled,
    reason,
    trialEndsAt: trialEndsAt ? new Date(trialEndsAt).toISOString() : null,
    trialDaysRemaining: trialDaysRemaining(trialEndsAt),
    hasSubscription: has,
    paymentFailed: sub?.status === "past_due",
    plan: sub ? plan : null,
    bill: bill(plan, activeEmployees),
    currentPeriodEnd: sub?.currentPeriodEnd ? new Date(sub.currentPeriodEnd).toISOString() : null,
    cancelAtPeriodEnd: !!sub?.cancelAtPeriodEnd,
    subscriptionStatus: sub?.status ?? null,
  };
}
