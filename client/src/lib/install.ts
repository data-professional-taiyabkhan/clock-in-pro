import { useSyncExternalStore } from "react";

/** Chrome offers to put the app on the home screen once per page load; hold on to that offer until someone asks for it. */
interface Offer extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> }
let offer: Offer | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); offer = e as Offer; tell(); });
  window.addEventListener("appinstalled", () => { offer = null; tell(); });
}

export const onHomeScreen = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

export type InstallWay = "ask" | "iphone" | "android" | "none";
export function useInstall(): { way: InstallWay; ask: () => Promise<boolean> } {
  const ready = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => offer);
  const phone = navigator.userAgent;
  const iphone = /iPhone|iPod/.test(phone) || (/Mac/.test(phone) && navigator.maxTouchPoints > 1);
  const way: InstallWay = onHomeScreen() ? "none" : ready ? "ask" : iphone ? "iphone" : /Android/.test(phone) ? "android" : "none";
  return {
    way,
    ask: async () => {
      if (!offer) return false;
      await offer.prompt();
      const { outcome } = await offer.userChoice;
      offer = null;
      tell();
      return outcome === "accepted";
    },
  };
}

/** Which workplace this phone last signed in to, so the home screen icon opens the right sign-in page. */
const KEY = "clockinpro-workplace";
export const rememberWorkplace = (slug: string) => { try { localStorage.setItem(KEY, slug); } catch { /* private window */ } };
export const lastWorkplace = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
