/**
 * Emails managers who'd otherwise be caught out by money:
 *   - the day charging is switched on, everyone who joined while it was free hears about it once,
 *   - three days before free time runs out, anyone without a card gets a reminder.
 * Runs once a day. Does nothing while Clock-In Pro is free for everyone.
 */
import type { Organization } from "@shared/schema";
import { storage } from "../storage";
import { ENTITLED_STATUSES, chargingFrom, freeUntil, isCharging } from "../lib/billing";
import { sendChargingStartsEmail, sendTrialExpiringEmail } from "../lib/email";

const DAY = 24 * 60 * 60 * 1000;
const key = (date: Date) => date.toISOString().slice(0, 10);

/** The table of handled Stripe events also remembers which of these have gone out, so a restart never sends one twice. */
async function once(what: string, send: () => Promise<{ ok: boolean }>): Promise<boolean> {
  if (await storage.getWebhookEvent(what)) return false;
  if (!(await send()).ok) return false;
  await storage.createWebhookEvent({ stripeEventId: what, eventType: "reminder" });
  return true;
}

async function remind(org: Organization): Promise<number> {
  if (org.kind !== "customer") return 0;
  const sub = await storage.getSubscription(org.id);
  if (sub && ENTITLED_STATUSES.includes(sub.status)) return 0;

  const from = chargingFrom()!;
  const until = freeUntil(org)!;
  const left = until.getTime() - Date.now();
  if (left <= 0) return 0;

  // Their own free month ends sooner than the day we start charging, so they joined while it was free
  const joinedFree = until.getTime() === from.getTime();
  const nearlyOver = left <= 3 * DAY;
  if (!joinedFree && !nearlyOver) return 0;

  const seats = await storage.getActiveEmployeeCount(org.id);
  let sent = 0;
  for (const admin of await storage.getOrganizationAdmins(org.id)) {
    const to = { to: admin.email, firstName: admin.firstName, organisationName: org.name };
    if (nearlyOver) {
      if (await once(`reminder:ending:${key(until)}:${admin.id}`, () => sendTrialExpiringEmail({ ...to, daysRemaining: Math.max(1, Math.ceil(left / DAY)) }))) sent++;
    } else if (await once(`reminder:charging:${key(from)}:${admin.id}`, () => sendChargingStartsEmail({ ...to, from, seats }))) sent++;
  }
  return sent;
}

async function run(): Promise<void> {
  let sent = 0;
  for (const org of await storage.getAllOrganizations()) {
    try {
      sent += await remind(org);
    } catch (error) {
      console.error(`[billing-reminder] Failed for org ${org.id}:`, error);
    }
  }
  if (sent) console.log(`[billing-reminder] Sent ${sent}`);
}

export function startTrialExpiryReminderJob(): void {
  if (!isCharging()) return;
  const safely = () => run().catch((error) => console.error("[billing-reminder] Job error:", error));
  setTimeout(safely, 60_000);
  setInterval(safely, DAY);
  console.log("Billing reminder job scheduled (every 24h)");
}
