// Clock-In Pro does not use a service worker any more.
// Older versions of the app installed one that served a cached index.html first, which can leave
// returning visitors on a stale build after a deploy. This replacement clears those caches,
// unregisters itself and reloads open tabs onto the live site. Nothing registers it today.
self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
      await self.registration.unregister();
      const windows = await self.clients.matchAll({ type: "window" });
      windows.forEach((client) => client.navigate(client.url));
    })(),
  );
});
