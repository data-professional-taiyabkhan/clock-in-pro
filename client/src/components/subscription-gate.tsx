import type { ReactNode } from "react";
import { signOut, useOrg, useUser } from "@/lib/session";
import { PRICE, useBilling, useCheckout, usePortal } from "@/lib/billing";
import { count, pounds } from "@/lib/format";
import { colourOf } from "@/lib/colour";
import { Button } from "@/components/ui/button";
import { Waiting } from "@/components/app/frame";
import { Street, StreetTitle, TextLink } from "@/components/app/street";

/** Lets a workplace in while its free month or subscription is running, and says plainly what to do when it isn't. */
export function SubscriptionGate({ children }: { children: ReactNode }) {
  const { data: billing, isLoading } = useBilling();
  const { data: user } = useUser();
  const { data: org } = useOrg();
  const checkout = useCheckout();
  const portal = usePortal();

  if (isLoading) return <Waiting />;
  if (!billing || billing.isActive) return <>{children}</>;

  const manager = user?.role === "admin";
  const cancelled = billing.subscriptionStatus === "canceled";
  const busy = checkout.isPending || portal.isPending;
  const staff = Math.max(1, billing.activeEmployees);

  return (
    <Street name={org?.name} colour={colourOf(org)} logoUrl={org?.logoUrl} theirs>
      {manager ? (
        <>
          <StreetTitle text="Your rota, hours and staff are all still here. Choose how to pay and everyone can clock in again straight away.">
            {cancelled ? "Your subscription has ended" : billing.paymentFailed ? "Your last payment didn't go through" : "Your free month has ended"}
          </StreetTitle>
          <div className="mt-7 space-y-3">
            {billing.hasSubscription && !cancelled ? (
              <Button size="lg" className="w-full" disabled={busy} onClick={() => portal.mutate(undefined)}>Update your card</Button>
            ) : (
              (["monthly", "annual"] as const).map((plan) => (
                <button key={plan} type="button" disabled={busy} onClick={() => checkout.mutate({ priceType: plan })} className="flex w-full items-center justify-between gap-4 rounded-2xl border-2 border-border bg-card p-4 text-left hover:border-foreground disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <span>
                    <span className="block text-[17px] font-semibold">{plan === "monthly" ? "Pay monthly" : "Pay yearly"}</span>
                    <span className="block text-[15px] text-muted-foreground">{pounds(PRICE[plan] * (plan === "annual" ? 12 : 1))} for each member of staff</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block font-brand text-3xl font-extrabold leading-none">{pounds(PRICE[plan] * staff * (plan === "annual" ? 12 : 1))}</span>
                    <span className="text-sm text-muted-foreground">{plan === "annual" ? "a year" : "a month"} for {count(staff, "person", "people")}</span>
                  </span>
                </button>
              ))
            )}
          </div>
        </>
      ) : (
        <StreetTitle text={`Tell your manager you can't clock in. Until it's sorted, write your times down so your hours aren't lost.`}>Clocking in is paused</StreetTitle>
      )}
      <p className="mt-7"><button type="button" className={TextLink} onClick={() => signOut(org && !manager ? `/org/${org.slug}` : "/")}>Sign out</button></p>
    </Street>
  );
}
