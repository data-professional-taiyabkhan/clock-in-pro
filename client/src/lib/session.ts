import { useQuery } from "@tanstack/react-query";
import { rememberRole } from "@/lib/ahead";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { leaveDemo } from "@/lib/demo";
import { setTimeZone } from "@/lib/format";
import { stopLooking } from "@/lib/geo";
import type { SafeUser } from "@/lib/types";
import type { BreakRule } from "@shared/attendance";

/** What anyone may see of a workplace: enough to draw its sign-in page. */
export interface PublicOrg {
  id: number;
  name: string;
  slug: string;
  logoUrl: string | null;
  brandColor: string | null;
  wallpaperUrl: string | null;
  wallpaperPreset: string | null;
  welcomeTitle: string | null;
  welcomeMessage: string | null;
  /** Off = this workplace doesn't use faces, only PINs. */
  faceCheck: boolean;
}
export interface Org extends PublicOrg {
  latenessGraceMinutes: number;
  timezone: string;
  breakRule: BreakRule;
  trialEndsAt: string | null;
  /** The made-up café people look round. */
  demo: boolean;
}

export const useUser = () => useQuery<SafeUser | null>({ queryKey: ["/api/user"] });

export const myOrg = {
  queryKey: ["/api/organization"],
  queryFn: async () => {
    const org: Org = await apiRequest("/api/organization");
    setTimeZone(org.timezone);
    if (org.demo) stopLooking();
    return org;
  },
};
export const useOrg = () => useQuery<Org>(myOrg);

export const refresh = (...keys: string[]) => Promise.all(keys.map((key) => queryClient.invalidateQueries({ queryKey: [key] })));

export async function signOut(to = "/") {
  if (queryClient.getQueryData<Org>(myOrg.queryKey)?.demo) return leaveDemo();
  await apiRequest("/api/logout", { method: "POST" }).catch(() => undefined);
  queryClient.clear();
  rememberRole(null);
  window.location.href = to;
}
