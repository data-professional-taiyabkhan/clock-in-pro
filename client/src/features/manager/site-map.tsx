import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface Place { lat: number; lng: number }

/**
 * The real streets, with the boundary drawn on them. The pin stays in the middle and the map moves under it, which is
 * easier with a thumb than dragging a pin. It stays still until someone asks to move it, so scrolling past can't shift it.
 */
export default function SiteMap({ place, radius, onMove }: { place: Place; radius: number; onMove: (p: Place) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map>();
  const ring = useRef<L.Circle>();
  const tell = useRef(onMove);
  tell.current = onMove;
  const [moving, setMoving] = useState(false);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    const m = L.map(box.current!, { zoomControl: false, attributionControl: false, dragging: false, touchZoom: false, doubleClickZoom: false, scrollWheelZoom: false, boxZoom: false, keyboard: false, zoomSnap: 0.25 });
    m.setView([place.lat, place.lng], 17);
    const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19 }).addTo(m);
    tiles.on("tileerror", () => setMissing(true));
    tiles.on("tileload", () => setMissing(false));
    ring.current = L.circle([place.lat, place.lng], { radius, color: "#12A46B", weight: 3, fillColor: "#3DDC97", fillOpacity: 0.18, interactive: false }).addTo(m);
    m.on("move", () => ring.current!.setLatLng(m.getCenter()));
    map.current = m;
    // The sheet slides in, so the box only has its real size a moment later
    const settle = new ResizeObserver(() => { m.invalidateSize({ animate: false }); });
    settle.observe(box.current!);
    return () => { settle.disconnect(); m.remove(); };
    // The map is made once; the effects below keep it up to date
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A new postcode, "I'm there now" or another distance: show the whole boundary
  useEffect(() => {
    const m = map.current!;
    ring.current!.setRadius(radius);
    if (moving) return;
    ring.current!.setLatLng([place.lat, place.lng]);
    m.invalidateSize({ animate: false });
    m.fitBounds(L.latLng(place.lat, place.lng).toBounds(radius * 2), { padding: [18, 18], animate: false });
  }, [place.lat, place.lng, radius, moving]);

  useEffect(() => {
    const m = map.current!;
    for (const way of [m.dragging, m.touchZoom, m.doubleClickZoom, m.scrollWheelZoom, m.keyboard]) if (moving) way.enable(); else way.disable();
    // Pinching and scrolling keep the pin where it is
    m.options.touchZoom = "center";
    m.options.scrollWheelZoom = "center";
    m.options.doubleClickZoom = "center";
    if (moving && m.getZoom() < 17.5) m.setZoom(17.5);
  }, [moving]);

  const done = () => {
    const c = map.current!.getCenter();
    tell.current({ lat: Number(c.lat.toFixed(6)), lng: Number(c.lng.toFixed(6)) });
    setMoving(false);
  };

  return (
    <div>
      <div className={cn("relative isolate overflow-hidden rounded-2xl border-2", moving ? "border-fence" : "border-border")}>
        <div className={cn(!moving && "pointer-events-none")}>
          {/* Leaflet adds classes of its own to this one, and React would wipe them if ours ever changed */}
          <div ref={box} aria-label="Map of your site" className="h-64 w-full bg-secondary sm:h-72 dark:[&_.leaflet-tile-pane]:[filter:invert(1)_hue-rotate(185deg)_brightness(0.95)_contrast(0.9)]" />
        </div>
        {missing && <p className="absolute inset-x-0 top-0 z-[500] bg-card/95 px-4 py-2 text-center text-sm">The map isn't loading. The place is still saved.</p>}
        <svg aria-hidden viewBox="0 0 40 52" className={cn("pointer-events-none absolute left-1/2 top-1/2 z-[450] h-[52px] w-10 -translate-x-1/2 -translate-y-full drop-shadow-md transition-transform", moving && "-translate-y-[108%]")}>
          <path d="M20 51 C20 51 3 32 3 19 A17 17 0 0 1 37 19 C37 32 20 51 20 51 Z" fill="#2A2580" stroke="#fff" strokeWidth="2.5" />
          <path d="M11.5 14 H28.5 L30.5 20 H9.5 Z" fill="#3DDC97" /><rect x="12" y="20" width="16" height="8.5" fill="#F7F0E1" /><rect x="21.5" y="22" width="4" height="6.5" fill="#2A2580" />
        </svg>
        {moving && (
          <div className="absolute right-2.5 top-2.5 z-[460] flex flex-col gap-1.5">
            {([["+", "Closer", 1], ["−", "Further out", -1]] as const).map(([sign, label, by]) => (
              <button key={sign} type="button" aria-label={label} onClick={() => map.current!.setZoom(map.current!.getZoom() + by)} className="grid h-11 w-11 place-items-center rounded-xl border border-border bg-card font-brand text-2xl font-bold leading-none">{sign}</button>
            ))}
          </div>
        )}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="absolute bottom-0 right-0 z-[460] rounded-tl-lg bg-card/90 px-2 py-0.5 text-xs text-muted-foreground">© OpenStreetMap</a>
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button type="button" variant={moving ? "default" : "outline"} onClick={() => (moving ? done() : setMoving(true))}>{moving ? "That's the place" : "Move the pin"}</Button>
        {moving && <span className="text-[15px] text-muted-foreground">Drag the map until the pin is on your door.</span>}
      </div>
    </div>
  );
}
