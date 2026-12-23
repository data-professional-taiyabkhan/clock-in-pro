import { lazy, type ComponentType } from "react";
import type { QueryKey } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";

/** Ask for something before the screen that shows it is open. Anything we already have is left alone. */
export function fetchAhead(...what: (string[] | { queryKey: QueryKey; queryFn: () => Promise<any> })[]) {
  for (const q of what) void queryClient.prefetchQuery(Array.isArray(q) ? { queryKey: q } : q);
}

/** Once the phone has nothing better to do. */
export function whenIdle(run: () => void): () => void {
  if ("requestIdleCallback" in window) {
    const id = window.requestIdleCallback(run, { timeout: 2500 });
    return () => window.cancelIdleCallback(id);
  }
  const id = setTimeout(run, 700);
  return () => clearTimeout(id);
}

/** A page whose code can be fetched ahead of time. Once it's here it opens in the same instant, with nothing in between. */
export function page(load: () => Promise<{ default: ComponentType<any> }>) {
  let ready: ComponentType<any> | null = null;
  const fetchCode = () => load().then((m) => { ready = m.default; return m; });
  const Later = lazy(fetchCode);
  const Page = (props: Record<string, unknown>) => (ready ? <Now of={ready} {...props} /> : <Later {...props} />);
  return Object.assign(Page, { ahead: () => { fetchCode().catch(() => undefined); } });
}
const Now = ({ of: Loaded, ...props }: { of: ComponentType<any> }) => <Loaded {...props} />;

/** Who used this phone last, so their screens can be on the way before the server has said who's signed in. */
const KEY = "clockinpro-role";
export const lastRole = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
export const rememberRole = (role: string | null) => { try { if (role) localStorage.setItem(KEY, role); else localStorage.removeItem(KEY); } catch { /* private window */ } };
