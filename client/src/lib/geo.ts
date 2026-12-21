export interface UserLocation {
  latitude?: number;
  longitude?: number;
}

/**
 * Best-effort GPS fix. Resolves undefined if location is unavailable, refused or slow;
 * the server decides whether location is required (only for staff tied to sites).
 * The browser's own timeout doesn't count time spent on the permission prompt, so we
 * also cap the total wait to keep the clock-in button from spinning forever.
 */
export function getUserLocation(maxWaitMs = 15000): Promise<UserLocation | undefined> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return resolve(undefined);

    let settled = false;
    const finish = (value: UserLocation | undefined) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => finish(undefined), maxWaitMs);

    navigator.geolocation.getCurrentPosition(
      (pos) => finish({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
      () => finish(undefined),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 120000 },
    );
  });
}
