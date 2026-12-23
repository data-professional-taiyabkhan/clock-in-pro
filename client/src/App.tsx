import { Suspense, useEffect } from "react";
import { Redirect, Route, Switch, useLocation } from "wouter";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { fetchAhead, lastRole, page, rememberRole, whenIdle } from "@/lib/ahead";
import { myOrg, refresh, useUser } from "@/lib/session";
import { BILLING, START } from "@/lib/billing";
import { lastWorkplace, onHomeScreen } from "@/lib/install";
import { Toaster } from "@/components/ui/toaster";
import { useToast } from "@/hooks/use-toast";
import { ThemeProvider } from "@/components/theme-provider";
import { SubscriptionGate } from "@/components/subscription-gate";
import { StagingBanner } from "@/components/staging-banner";
import { Waiting } from "@/components/app/frame";

// Each part loads when it's opened, so a phone clocking in never downloads the manager's screens
const LandingPage = page(() => import("@/pages/landing-page"));
const FilmPage = page(() => import("@/pages/film-page"));
const DemoPage = page(() => import("@/pages/demo-page"));
const PricingPage = page(() => import("@/pages/pricing-page"));
const SecurityPage = page(() => import("@/pages/security-page"));
const PrivacyPage = page(() => import("@/pages/privacy-page"));
const TermsPage = page(() => import("@/pages/terms-page"));
const LoginPage = page(() => import("@/pages/login-page"));
const SignupPage = page(() => import("@/pages/signup-page"));
const OrgLoginPage = page(() => import("@/pages/org-login-page"));
const SetupPage = page(() => import("@/pages/setup-page"));
const ForgotPasswordPage = page(() => import("@/pages/forgot-password-page"));
const ResetPasswordPage = page(() => import("@/pages/reset-password-page"));
const NotFound = page(() => import("@/pages/not-found"));
const StaffApp = page(() => import("@/features/staff/staff-app"));
const ManagerApp = page(() => import("@/features/manager/manager-app"));

// Someone who was signed in last time probably still is. Ask for their screens now, not once each answer is in.
const role = lastRole();
if (role) {
  fetchAhead(["/api/user"], myOrg, [BILLING]);
  if (role === "admin") { ManagerApp.ahead(); import("@/features/manager/data").then((m) => m.managerAhead()); }
  else { StaffApp.ahead(); import("@/features/staff/data").then((m) => m.staffAhead()); }
}

/** The pages someone is likely to open next. */
function usePagesAhead(signedIn: boolean) {
  const [at] = useLocation();
  useEffect(() => {
    const next = at.startsWith("/org/") || at.startsWith("/setup/") ? [StaffApp] : at === "/login" || at === "/signup" ? [ManagerApp] : signedIn ? [] : [PricingPage, SecurityPage, SignupPage, LoginPage];
    return whenIdle(() => next.forEach((p) => p.ahead()));
  }, [at, signedIn]);
}

/** Back from one of Stripe's pages: ?billing=success, cancelled or portal. */
function useStripeReturn() {
  const { toast } = useToast();
  useEffect(() => {
    const url = new URL(window.location.href);
    const billing = url.searchParams.get("billing");
    if (!billing) return;
    url.searchParams.delete("billing");
    window.history.replaceState({}, "", url.pathname + url.search + url.hash);
    if (billing === "practised") toast({ title: "Paid, for practice", description: "Stripe took the payment from the pretend card. The invoice is under Card, invoices and plan." });
    if (billing === "success") toast({ title: "Your card is saved", description: "Nothing is charged until your free month ends." });
    if (billing === "cancelled") toast({ title: "No card added", description: "That's fine. Your free month carries on, and you can add one from Settings." });
    // Ask Stripe what changed rather than waiting for it to tell us
    fetch("/api/billing/sync", { method: "POST", credentials: "include" }).catch(() => undefined).finally(() => refresh(BILLING));
  }, [toast]);
}

/** A new page starts at the top, unless its address points somewhere on it. */
function useScrollToTop() {
  const [location] = useLocation();
  useEffect(() => { if (!window.location.hash) window.scrollTo(0, 0); }, [location]);
}

const TITLES: Record<string, string> = {
  "/film": "The film", "/demo": "The demo", "/pricing": "Pricing", "/security": "Security", "/privacy": "Privacy notice", "/terms": "Terms",
  "/login": "Sign in", "/signup": START, "/forgot-password": "Forgotten password", "/reset-password": "New password",
  "/rota": "Rota", "/staff": "Staff", "/hours": "Hours", "/sites": "Sites", "/settings": "Settings", "/shifts": "Shifts", "/me": "Me",
};

/** The name on the browser's tab. */
function usePageTitle(role?: string) {
  const [at] = useLocation();
  useEffect(() => {
    const name = TITLES[at] ?? (at.startsWith("/setup/") ? "Set up" : at.startsWith("/org/") ? "Sign in" : at === "/" && role ? (role === "admin" ? "Today" : "Clock") : null);
    document.title = name ? `${name} | Clock-In Pro` : "Clock-In Pro: the time clock on your team's phones";
  }, [at, role]);
}

/** Someone who tapped the icon on their home screen wants to clock in, not to read about the product. */
function Home() {
  const workplace = lastWorkplace();
  if (onHomeScreen()) return <Redirect to={workplace ? `/org/${workplace}` : "/login"} />;
  return <LandingPage />;
}

const APP_PATHS = ["/rota", "/staff", "/hours", "/sites", "/settings", "/shifts", "/me"];

function Pages() {
  const { data: user, isLoading } = useUser();
  useStripeReturn();
  useScrollToTop();
  usePageTitle(user?.role);
  usePagesAhead(!!user);
  useEffect(() => { if (!isLoading) rememberRole(user?.role ?? null); }, [isLoading, user?.role]);
  if (isLoading) return <Waiting />;

  return (
    <Switch>
      <Route path="/film"><FilmPage /></Route>
      <Route path="/demo"><DemoPage /></Route>
      <Route path="/pricing"><PricingPage /></Route>
      <Route path="/security"><SecurityPage /></Route>
      <Route path="/privacy"><PrivacyPage /></Route>
      <Route path="/terms"><TermsPage /></Route>
      <Route path="/forgot-password"><ForgotPasswordPage /></Route>
      <Route path="/reset-password"><ResetPasswordPage /></Route>
      <Route path="/setup/:token"><SetupPage /></Route>
      {/* Managers can look at their own sign-in page while signed in */}
      <Route path="/org/:slug">{user && user.role !== "admin" ? <Redirect to="/" /> : <OrgLoginPage />}</Route>
      <Route path="/login">{user ? <Redirect to="/" /> : <LoginPage />}</Route>
      <Route path="/signup">{user ? <Redirect to="/" /> : <SignupPage />}</Route>
      {user ? (
        <Route>
          <SubscriptionGate>{user.role === "admin" ? <ManagerApp user={user} /> : <StaffApp user={user} />}</SubscriptionGate>
        </Route>
      ) : (
        <Route><SignedOut /></Route>
      )}
    </Switch>
  );
}

function SignedOut() {
  const [at] = useLocation();
  if (at === "/") return <Home />;
  if (APP_PATHS.some((p) => at === p || at.startsWith(`${p}/`))) return <Redirect to={lastWorkplace() ? `/org/${lastWorkplace()}` : "/login"} />;
  return <NotFound />;
}

export default function App() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <StagingBanner />
        <Suspense fallback={<Waiting />}>
          <Pages />
        </Suspense>
        <Toaster />
      </QueryClientProvider>
    </ThemeProvider>
  );
}
