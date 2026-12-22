import { useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { setTimeZone } from "@/lib/format";
import type { SafeUser } from "@/lib/types";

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
  trialEndsAt: string | null;
}

export const useUser = () => useQuery<SafeUser | null>({ queryKey: ["/api/user"] });

export const useOrg = () =>
  useQuery<Org>({
    queryKey: ["/api/organization"],
    queryFn: async () => {
      const org: Org = await apiRequest("/api/organization");
      setTimeZone(org.timezone);
      return org;
    },
  });

export const refresh = (...keys: string[]) => Promise.all(keys.map((key) => queryClient.invalidateQueries({ queryKey: [key] })));

export async function signOut(to = "/") {
  await apiRequest("/api/logout", { method: "POST" }).catch(() => undefined);
  queryClient.clear();
  window.location.href = to;
}
