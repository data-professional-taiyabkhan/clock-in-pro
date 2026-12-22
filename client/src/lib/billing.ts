import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { cleanError } from "@/lib/types";
import { toast } from "@/hooks/use-toast";

/** False while Clock-In Pro is free for everyone. The server marks the page once CHARGING_FROM is set (see the README). */
export const CHARGING = document.documentElement.dataset.charging === "on";
/** What the button that leads to sign-up says. */
export const START = CHARGING ? "Start your free month" : "Start for free";

export type Plan = "monthly" | "annual";
/** Pounds for each member of staff, each month. */
export const PRICE: Record<Plan, number> = { monthly: 3.5, annual: 3 };

export interface BillingStatus {
  isActive: boolean;
  reason: "free" | "trial_no_card" | "trial_with_card" | "subscription_active" | "payment_failed" | "subscription_required" | "org_not_found";
  stripeConfigured: boolean;
  trialEndsAt: string | null;
  trialDaysRemaining: number;
  hasSubscription: boolean;
  paymentFailed: boolean;
  plan: Plan | null;
  pricePerSeat: number;
  activeEmployees: number;
  billedSeats: number;
  estimatedCharge: number;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  subscriptionStatus: string | null;
}

export const BILLING = "/api/billing/status";
export const useBilling = () =>
  useQuery<BillingStatus>({
    queryKey: [BILLING],
    // While it's switched off, look often, so paying lets everyone straight back in
    refetchInterval: (q) => (q.state.data && !q.state.data.isActive ? 5_000 : 5 * 60_000),
  });

const goTo = (path: string, title: string) => ({
  mutationFn: async (body?: { priceType: Plan }) => {
    const { url } = await apiRequest(path, { method: "POST", body });
    if (!url) throw new Error("Stripe didn't send us a page to open");
    window.location.href = url;
  },
  onError: (e: unknown) => { toast({ title, description: cleanError(e), variant: "destructive" as const }); },
});
/** Stripe's own page for adding a card. */
export const useCheckout = () => useMutation(goTo("/api/billing/checkout-session", "We couldn't open the card page"));
/** Stripe's own page for invoices, changing the card or plan, and cancelling. */
export const usePortal = () => useMutation(goTo("/api/billing/portal-session", "We couldn't open the billing page"));
