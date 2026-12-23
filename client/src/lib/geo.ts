export interface UserLocation {
  latitude: number;
  longitude: number;
  /** Metres it could be out by, as the phone sees it. */
  accuracy: number;
}

/** Close enough to stop looking. */
const GOOD_METRES = 35;
/** The first answer is often a rough one from the Wi-Fi. This is how long a better one gets. */
const BETTER_MS = 3500;
const FRESH_MS = 45_000;

let last: { fix: UserLocation; at: number } | null = null;

let looking = true;
/** In the demo nobody's at the made-up café, so there's no point asking the phone. */
export const stopLooking = () => { looking = false; };

/**
 * Where the phone is, as exactly as it can say within a few seconds. Resolves undefined if it's refused, switched off or too slow;
 * the server decides whether it was needed. The browser's own timeout doesn't count the time a permission question is on
 * screen, so there's a limit on the whole wait too.
 */
export function getUserLocation(maxWaitMs = 15_000): Promise<UserLocation | undefined> {
  if (!looking) return Promise.resolve(undefined);
  if (last && Date.now() - last.at < FRESH_MS && last.fix.accuracy <= GOOD_METRES) return Promise.resolve(last.fix);
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return resolve(undefined);
    let best: UserLocation | undefined;
    let better: ReturnType<typeof setTimeout> | undefined;
    const finish = () => {
      navigator.geolocation.clearWatch(watch);
      clearTimeout(limit);
      clearTimeout(better);
      if (best) last = { fix: best, at: Date.now() };
      resolve(best);
    };
    const limit = setTimeout(finish, maxWaitMs);
    const watch = navigator.geolocation.watchPosition(
      ({ coords }) => {
        if (!best || coords.accuracy < best.accuracy) best = { latitude: coords.latitude, longitude: coords.longitude, accuracy: Math.round(coords.accuracy) };
        if (best.accuracy <= GOOD_METRES) finish();
        else better ??= setTimeout(finish, BETTER_MS);
      },
      (error) => { if (best || error.code === error.PERMISSION_DENIED) finish(); },
      { enableHighAccuracy: true, timeout: maxWaitMs, maximumAge: 20_000 },
    );
  });
}

/** Start looking while someone reads the clock, so there's no wait when they tap. Only if they've already said yes: it never asks. */
export async function locateAhead(): Promise<void> {
  if (!looking) return;
  try {
    const { state } = await navigator.permissions.query({ name: "geolocation" });
    if (state === "granted") await getUserLocation();
  } catch { /* an older browser, which will simply look when they tap */ }
}

export const isIPhone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
