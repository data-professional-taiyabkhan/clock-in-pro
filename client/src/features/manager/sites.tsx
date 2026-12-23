import { lazy, Suspense, useEffect, useState, type FormEvent } from "react";
import { useLocation, useSearch } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Crosshair, Plus } from "lucide-react";
import { distanceMetres, howFar } from "@shared/distance";
import { apiRequest } from "@/lib/queryClient";
import { refresh } from "@/lib/session";
import { getUserLocation } from "@/lib/geo";
import { findPostcode, isPostcode, nearestPostcode } from "@/lib/postcode";
import { cleanError, fullName, type Location } from "@/lib/types";
import { count } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Slider } from "@/components/ui/slider";
import { Field, Nothing, Notice, PageHead } from "@/components/app/kit";
import { Trouble } from "@/components/app/street";
import { PAIRS, SITES, employeesOf, usePairs, useSites, useStaff } from "./data";

const SiteMap = lazy(() => import("./site-map"));

export function SitesPage() {
  const { data: sites } = useSites();
  const { data: staff } = useStaff();
  const { data: pairs } = usePairs();
  const [, go] = useLocation();
  const wantsNew = new URLSearchParams(useSearch()).has("new");
  const [open, setOpen] = useState<Location | "new" | null>(wantsNew ? "new" : null);
  useEffect(() => { if (wantsNew) go("/sites", { replace: true }); }, [wantsNew, go]);
  if (!sites || !staff || !pairs) return <Skeleton className="h-[60vh] w-full" />;

  const team = employeesOf(staff);
  const anywhere = team.filter((u) => !pairs.some((p) => p.userId === u.id));
  const at = (id: number) => pairs.filter((p) => p.locationId === id && team.some((u) => u.id === p.userId)).length;

  return (
    <>
      <PageHead title={sites.length ? count(sites.length, "site") : "Where you work"} text="Staff can only clock in from inside the green boundary of a site they work at.">
        <Button className="h-12" onClick={() => setOpen("new")}><Plus />Add a site</Button>
      </PageHead>

      {sites.length > 0 && anywhere.length > 0 && (
        <Notice className="mt-6">{anywhere.length === 1 ? `${anywhere[0].firstName} isn't down for any site, so ${anywhere[0].firstName} can clock in from anywhere.` : `${anywhere.length} people aren't down for any site, so they can clock in from anywhere.`}</Notice>
      )}

      {sites.length === 0 ? (
        <Nothing className="mt-8" title="No sites yet" text="Add your shop, café or yard with its postcode, then choose how far the boundary reaches."><Button onClick={() => setOpen("new")}>Add your first site</Button></Nothing>
      ) : (
        <ul className="mt-8 grid gap-x-10 gap-y-2 border-t-2 border-foreground md:grid-cols-2">
          {sites.map((s) => {
            const pinned = s.latitude !== null && s.longitude !== null;
            return (
              <li key={s.id} className="min-w-0 border-b border-border">
                <button type="button" onClick={() => setOpen(s)} className="flex w-full items-center gap-5 py-5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <Ground radius={s.radiusMeters ?? 100} className="w-32 shrink-0 sm:w-36" />
                  <span className="min-w-0 flex-1">
                    <span className="block one-line font-brand text-[1.9rem] font-extrabold leading-none">{s.name}</span>
                    <span className="mt-1.5 block truncate text-[15px] text-muted-foreground">{[s.address, s.postcode].filter(Boolean).join(", ")}</span>
                    <span className="block text-[15px] text-muted-foreground">{pinned ? `${s.radiusMeters ?? 100} metres around it` : <b className="text-destructive">Needs a place on the map</b>}, {at(s.id) ? count(at(s.id), "person works", "people work") : "nobody works"} here</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {open && <SiteSheet key={open === "new" ? "new" : open.id} site={open === "new" ? null : open} onClose={() => setOpen(null)} staffIds={open === "new" ? (sites.length === 0 ? team.map((u) => u.id) : []) : pairs.filter((p) => p.locationId === open.id).map((p) => p.userId)} />}
    </>
  );
}

/** The shop inside its boundary. The ring grows with the distance, the shop doesn't. */
function Ground({ radius, className }: { radius: number; className?: string }) {
  // 25 m to 2 km on a curve, so the first hundred metres are easy to tell apart
  const t = Math.min(1, Math.log(radius / 25) / Math.log(80));
  const rx = 26 + t * 68;
  const shop = 1.05 - t * 0.55;
  return (
    <svg viewBox="0 0 200 108" aria-hidden className={className}>
      <rect width="200" height="108" rx="18" className="fill-[#E4EBF9] dark:fill-[#1A2150]" />
      <path d="M-4 40 L204 86 M58 -4 L96 112" className="stroke-white dark:stroke-[#262E68]" strokeWidth="9" />
      <ellipse cx="100" cy="62" rx={rx} ry={rx * 0.46} fill="#3DDC97" fillOpacity="0.2" stroke="#3DDC97" strokeWidth="3.5" />
      <g transform={`translate(100 64) scale(${shop})`}>
        <rect x="-14" y="-22" width="28" height="23" fill="#F7F0E1" />
        <rect x="-16" y="-25" width="32" height="5" fill="#2A2580" />
        <path d="M-16 -20 H16 L18 -12 H-18 Z" fill="#4F46E5" />
        <rect x="3" y="-9" width="8" height="10" fill="#2A2580" /><rect x="-11" y="-9" width="10" height="7" fill="#BFD8F4" />
      </g>
    </svg>
  );
}

const reach = (m: number) => (m <= 40 ? "Just the building" : m <= 90 ? "The building and the pavement outside" : m <= 200 ? "The building and the car park" : m <= 600 ? "A big site, or a few streets" : "A whole neighbourhood. That's a loose check");

/** Rougher than this and the middle of the postcode is the better guess. */
const ROUGH_METRES = 150;
/** Further from the postcode than this and they aren't standing at the site. */
const ELSEWHERE_METRES = 1600;

interface Spot { lat: number; lng: number; how: "saved" | "here" | "pin"; within?: number }

function SiteSheet({ site, staffIds, onClose }: { site: Location | null; staffIds: number[]; onClose: () => void }) {
  const { toast } = useToast();
  const { data: staff } = useStaff();
  const team = employeesOf(staff).sort((a, b) => fullName(a).localeCompare(fullName(b)));
  const [form, setForm] = useState({ name: site?.name ?? "", postcode: site?.postcode ?? "", address: site?.address ?? "" });
  const [radius, setRadius] = useState(site?.radiusMeters ?? 80);
  const [spot, setSpot] = useState<Spot | null>(site?.latitude && site.longitude ? { lat: Number(site.latitude), lng: Number(site.longitude), how: "saved" } : null);
  const [who, setWho] = useState(staffIds);
  const [locating, setLocating] = useState(false);
  const [problem, setProblem] = useState("");
  const [deleting, setDeleting] = useState(false);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const code = form.postcode.replace(/\s/g, "").toUpperCase();
  const lookup = useQuery({ queryKey: ["postcode", code], queryFn: () => findPostcode(code), enabled: isPostcode(code) && (!spot || spot.how === "here"), staleTime: Infinity, retry: 1 });
  const middle = lookup.data;
  // Where they stood beats the middle of the postcode, unless their device was only guessing or the postcode is somewhere else
  const away = spot?.how === "here" && middle ? distanceMetres(spot.lat, spot.lng, middle.lat, middle.lng) : 0;
  const guess = (spot?.within ?? 0) > ROUGH_METRES;
  const place = spot && !(middle && (guess || away > ELSEWHERE_METRES)) ? spot : middle ? { ...middle, how: "postcode" as const } : null;

  const useHere = async () => {
    setLocating(true);
    setProblem("");
    const fix = await getUserLocation();
    if (!fix) setProblem("We couldn't get your location. Allow it for this site in your browser, or use the postcode.");
    else {
      setSpot({ lat: fix.latitude, lng: fix.longitude, how: "here", within: fix.accuracy });
      const nearest = !code && fix.accuracy <= ROUGH_METRES ? await nearestPostcode(fix.latitude, fix.longitude).catch(() => "") : "";
      if (nearest) setForm((f) => ({ ...f, postcode: f.postcode || nearest }));
    }
    setLocating(false);
  };

  const save = useMutation({
    mutationFn: () => {
      const body = { ...form, postcode: middle?.postcode ?? form.postcode, radiusMeters: radius, latitude: place?.lat, longitude: place?.lng, staffIds: who };
      return site ? apiRequest(`/api/locations/${site.id}`, { method: "PUT", body }) : apiRequest("/api/locations", { method: "POST", body });
    },
    onSuccess: () => { refresh(SITES, PAIRS); toast({ title: site ? "Saved" : `${form.name} is ready` }); onClose(); },
  });
  const remove = useMutation({
    mutationFn: () => apiRequest(`/api/locations/${site!.id}`, { method: "DELETE" }),
    onSuccess: () => { refresh(SITES, PAIRS, "/api/rota"); toast({ title: `${site!.name} has been deleted` }); onClose(); },
    onError: (e) => { setDeleting(false); toast({ title: "That didn't work", description: cleanError(e), variant: "destructive" }); },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!place) return setProblem("We need to know where it is. Check the postcode, or press the button if you're there now.");
    save.mutate();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{site ? site.name : "Add a site"}</DialogTitle>
          <DialogDescription>{site ? "Changes count from the next clock-in." : "A shop, a café, a yard: anywhere your team starts work."}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-5">
          <Field label="What you call it">{(id) => <Input id={id} required maxLength={80} value={form.name} onChange={set("name")} />}</Field>
          <div className="space-y-2.5">
            <div className="grid grid-cols-[9rem_1fr] gap-3">
              {/* A different postcode is a different place, unless they're standing on the spot */}
              <Field label="Postcode">{(id) => <Input id={id} required autoComplete="postal-code" autoCapitalize="characters" value={form.postcode} onChange={(e) => { set("postcode")(e); setProblem(""); setSpot((s) => (s?.how === "here" ? s : null)); }} />}</Field>
              <Field label="Address, if it helps">{(id) => <Input id={id} maxLength={240} autoComplete="street-address" value={form.address} onChange={set("address")} />}</Field>
            </div>
            {(middle === null || lookup.isError) && (
              <p role="alert" className="text-[15px] font-medium text-destructive">{lookup.isError ? "We couldn't look that postcode up." : "We don't know that postcode. Check it."}{!place && " Or press the button if you're there now."}</p>
            )}
            <Button type="button" variant="outline" disabled={locating} onClick={useHere}><Crosshair />{locating ? "Finding you" : "I'm there now, use this spot"}</Button>
          </div>

          <div>
            <p className="text-[15px] font-semibold" id="radius">The boundary</p>
            <p className="mt-0.5 text-[15px] leading-relaxed text-muted-foreground" role="status">
              {!place ? (lookup.isFetching ? `Finding ${form.postcode}` : "Type the postcode and your street shows up here.")
                : place.how === "postcode" ? (away > ELSEWHERE_METRES && !guess ? `You're ${howFar(away)} from ${middle!.postcode}, so the pin is in the middle of the postcode. Move it onto your door.` : `This is the middle of ${middle!.postcode}, which can be a few doors away. Move the pin if it's not on your door.`)
                : place.how === "here" ? (guess ? `This device only knows where you are to within ${howFar(spot!.within!)}. Type the postcode, or move the pin onto your door.` : "The pin is where you are now. Move it if it's not quite right.")
                : "Staff can clock in from anywhere inside the green ring."}
            </p>
            <div className="mt-3">
              {place ? (
                <Suspense fallback={<div className="skeleton h-64 rounded-2xl bg-muted sm:h-72" />}><SiteMap place={place} radius={radius} onMove={(p) => setSpot({ ...p, how: "pin" })} /></Suspense>
              ) : (
                <Ground radius={radius} className="w-full" />
              )}
            </div>
            <Slider aria-labelledby="radius" className="mt-5" min={0} max={100} step={1} value={[toSlider(radius)]} onValueChange={([v]) => setRadius(fromSlider(v))} />
            <p className="mt-3"><b className="font-brand text-2xl font-extrabold">{radius} metres</b> <span className="text-[15px] text-muted-foreground">from the pin. {reach(radius)}.</span></p>
            {radius < 50 && <p className="mt-1 text-sm text-muted-foreground">Phones can be 20 metres out indoors, so a tight boundary may turn away people who are really there.</p>}
          </div>

          {team.length > 0 && (
            <fieldset>
              <legend className="flex w-full items-baseline justify-between text-[15px] font-semibold">
                Who works here
                <button type="button" className="font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground" onClick={() => setWho(who.length === team.length ? [] : team.map((u) => u.id))}>{who.length === team.length ? "Untick everyone" : "Tick everyone"}</button>
              </legend>
              <div className="mt-1 grid sm:grid-cols-2">
                {team.map((u) => (
                  <label key={u.id} className="flex min-h-[2.9rem] cursor-pointer items-center gap-3 text-base">
                    <Checkbox checked={who.includes(u.id)} onCheckedChange={(v) => setWho((w) => (v === true ? [...w, u.id] : w.filter((id) => id !== u.id)))} />
                    <span className="truncate">{fullName(u)}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          <Trouble>{problem || (save.isError && cleanError(save.error))}</Trouble>
          <Button type="submit" className="h-12 w-full" disabled={save.isPending || locating || (!place && lookup.isFetching)}>{site ? "Save" : "Add this site"}</Button>
          {site && <button type="button" className="text-[15px] font-semibold text-destructive underline decoration-2 underline-offset-4" onClick={() => setDeleting(true)}>Delete this site</button>}
        </form>
        <ConfirmDialog open={deleting} onOpenChange={setDeleting} title={`Delete ${site?.name}?`} description="Past clock-ins there stay on people's time cards. Anyone who only works here will be able to clock in from anywhere until you give them another site." confirmLabel="Delete it" cancelLabel="Keep it" destructive pending={remove.isPending} onConfirm={() => remove.mutate()} />
      </DialogContent>
    </Dialog>
  );
}

/** 25 m to 2,000 m on a slider that gives the short distances most of the room. */
const toSlider = (m: number) => Math.round((Math.log(m / 25) / Math.log(80)) * 100);
const fromSlider = (v: number) => { const m = 25 * 80 ** (v / 100); return m < 100 ? Math.round(m / 5) * 5 : m < 500 ? Math.round(m / 10) * 10 : Math.round(m / 50) * 50; };
