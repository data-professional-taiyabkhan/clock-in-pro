/**
 * The two Stripe accounts Clock-In Pro talks to, told apart by how their keys start:
 *
 *   sk_live_…  real cards and real money. Every customer.
 *   sk_test_…  Stripe's sandbox: the same pages, with pretend cards. Only our own workplace, which practises with it.
 *
 * A key is all either one needs. The prices, the page where people manage their card, and the address
 * Stripe sends its news to are found there, or made, the first time they're wanted.
 */
import type Stripe from "stripe";
import type { Organization } from "@shared/schema";
import { PRICES, lookupKey, stripePrice, type Plan, type PriceList } from "@shared/price";
import { getAppUrl, isProduction } from "./environment";

const API_VERSION = "2026-04-22.dahlia";
export const WEBHOOK_PATH = "/api/billing/webhook";
const NEWS = [
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
  "customer.subscription.trial_will_end",
  "invoice.paid",
  "invoice.payment_failed",
] as const;
/** Marks what's ours in an account that also sells other things. */
const OURS = { app: "clock-in-pro" };
const isOurs = (o: { metadata?: Stripe.Metadata | null }) => o.metadata?.app === OURS.app;

export interface Till {
  practice: boolean;
  stripe: () => Promise<Stripe>;
}

function till(starts: RegExp, practice: boolean): Till | null {
  const key = [process.env.STRIPE_LIVE_KEY, process.env.STRIPE_SECRET_KEY].map((k) => k?.trim()).find((k) => k && starts.test(k));
  if (!key) return null;
  let client: Promise<Stripe> | undefined;
  return { practice, stripe: () => (client ??= import("stripe").then(({ default: S }) => new S(key, { apiVersion: API_VERSION as any }))) };
}
const live = till(/^(sk|rk)_live_/, false);
const practice = till(/^(sk|rk)_test_/, true);

/** Whether real customers could pay. Copies on a laptop make do with pretend cards. */
export const canCharge = () => !!(live ?? (isProduction() ? null : practice));

/** Where this workplace pays, or null when it can't. */
export function tillFor(org: Pick<Organization, "kind">): Till | null {
  if (org.kind === "demo") return null;
  if (org.kind === "own") return practice;
  return live ?? (isProduction() ? null : practice);
}

/** The account a message says it comes from. */
export const tillThatSent = (message: { livemode?: unknown }) => (message.livemode === true ? live : practice);

// ── What each account has to have ─────────────────────────────────────────

export interface Shelf {
  prices: Record<Plan, string>;
  portal: string;
}
const PLANS = ["monthly", "annual"] as const;

/** The two prices as they are today. When a price changes, new ones are made and the old ones stay for whoever has them. */
async function findOrMakePrices(stripe: Stripe, list: PriceList) {
  const wanted = PLANS.map((plan) => lookupKey(plan, list));
  const { data: found } = await stripe.prices.list({ lookup_keys: wanted, active: true, limit: 10 });
  const productOf = (p: Stripe.Price) => (typeof p.product === "string" ? p.product : p.product.id);
  let product = found[0] && productOf(found[0]);
  if (!product) {
    const { data: products } = await stripe.products.list({ active: true, limit: 100 });
    product = products.find(isOurs)?.id
      ?? (await stripe.products.create({ name: "Clock-In Pro", description: "Clocking in, rotas and hours for your team.", metadata: OURS })).id;
  }
  const prices = {} as Record<Plan, string>;
  for (const plan of PLANS) {
    const key = lookupKey(plan, list);
    prices[plan] = found.find((p) => p.lookup_key === key)?.id
      ?? (await stripe.prices.create({ product, nickname: plan === "monthly" ? "Paid monthly" : "Paid yearly", lookup_key: key, metadata: OURS, ...stripePrice(plan, list) } as Stripe.PriceCreateParams)).id;
  }
  return { product, prices };
}

/** Stripe's own page for changing the card, getting invoices, switching between monthly and yearly, and cancelling. */
async function findOrMakePortal(stripe: Stripe, product: string, prices: Record<Plan, string>): Promise<string> {
  // The prices it offers are noted on it, because Stripe leaves them out of the list
  const offers = PLANS.map((p) => prices[p]).join(" ");
  const about: Stripe.BillingPortal.ConfigurationCreateParams = {
    metadata: { ...OURS, offers },
    business_profile: { headline: "Clock-In Pro", privacy_policy_url: "https://clockinpro.autostrata.ai/privacy", terms_of_service_url: "https://clockinpro.autostrata.ai/terms" },
    features: {
      customer_update: { enabled: true, allowed_updates: ["name", "email", "address"] },
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      subscription_cancel: { enabled: true, mode: "at_period_end" },
      subscription_update: { enabled: true, default_allowed_updates: ["price"], proration_behavior: "create_prorations", products: [{ product, prices: PLANS.map((p) => prices[p]) }] },
    },
  };
  const { data } = await stripe.billingPortal.configurations.list({ active: true, limit: 100 });
  const ours = data.find(isOurs);
  if (!ours) return (await stripe.billingPortal.configurations.create(about)).id;
  if (ours.metadata?.offers !== offers) await stripe.billingPortal.configurations.update(ours.id, about);
  return ours.id;
}

/** Asks Stripe to tell us what happens. Only from a public address: it can't reach a laptop. */
async function findOrMakeNews(stripe: Stripe): Promise<void> {
  const url = getAppUrl() + WEBHOOK_PATH;
  if (!url.startsWith("https://")) return;
  const { data } = await stripe.webhookEndpoints.list({ limit: 100 });
  if (data.some((e) => e.url === url && e.status === "enabled")) return;
  await stripe.webhookEndpoints.create({ url, enabled_events: [...NEWS], description: "Clock-In Pro", metadata: OURS });
}

const shelves = new Map<Till, Promise<Shelf>>();
/** Everything this account needs, found or made once. If Stripe doesn't answer, the next person to ask tries again. */
export function shelfOf(at: Till, list: PriceList = PRICES): Promise<Shelf> {
  let shelf = shelves.get(at);
  if (!shelf) {
    shelf = (async () => {
      const stripe = await at.stripe();
      const { product, prices } = await findOrMakePrices(stripe, list);
      const portal = await findOrMakePortal(stripe, product, prices);
      await findOrMakeNews(stripe);
      return { prices, portal };
    })();
    shelves.set(at, shelf);
    shelf.catch(() => shelves.delete(at));
  }
  return shelf;
}

/** Gets both accounts ready after a deploy, so a new key shows it works, or says what's wrong, straight away. */
export async function getStripeReady(): Promise<void> {
  if (!isProduction()) return;
  for (const at of [practice, live]) {
    if (!at) continue;
    const which = at.practice ? "practice" : "live";
    await shelfOf(at).then(
      ({ prices }) => console.log(`[stripe] The ${which} account is ready: ${prices.monthly}, ${prices.annual}`),
      (error) => console.error(`[stripe] The ${which} account isn't ready:`, error?.message ?? error),
    );
  }
}
