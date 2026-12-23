import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/app/kit";
import { useBilling, usePortal } from "@/lib/billing";
import { count, dateKeyOf, fullDate } from "@/lib/format";

/** Money matters that need doing, at the top of every page until they're done. */
export function BillingNotice() {
  const { data: b } = useBilling();
  const portal = usePortal();
  if (!b?.stripeConfigured || b.practice || b.reason === "free") return null;
  const card = <Button size="sm" className="h-10" disabled={portal.isPending} onClick={() => portal.mutate(undefined)}>{b.cancelAtPeriodEnd ? "Carry on with it" : "Update your card"}</Button>;
  if (b.paymentFailed) return <Notice tone="missing" action={card}>Your last payment didn't go through. We'll try again over the next few days, and your team can still clock in for now.</Notice>;
  if (b.cancelAtPeriodEnd && b.currentPeriodEnd) return <Notice action={card}>Your subscription finishes on {fullDate(dateKeyOf(b.currentPeriodEnd))}. After that your team can't clock in.</Notice>;
  if (b.reason === "trial_no_card" && b.trialDaysRemaining <= 10) {
    return <Notice action={<Button asChild size="sm" className="h-10"><Link href="/settings#billing">Add a card</Link></Button>}>{b.trialDaysRemaining <= 1 ? "Your free month ends today." : `${count(b.trialDaysRemaining, "day")} left of your free month.`} Add a card so clocking in doesn't stop.</Notice>;
  }
  return null;
}
