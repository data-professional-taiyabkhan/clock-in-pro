import { useEffect, useState, type FormEvent } from "react";
import { useLocation, useSearch } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { cleanError, fullName, type Location, type SafeUser } from "@/lib/types";
import type { Org } from "@/lib/session";
import { CHARGING, PRICE } from "@/lib/billing";
import { count, dateKeyOf, list, pounds } from "@/lib/format";
import { addDays, startOfWeek } from "@/lib/dates";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Choices, Field, Nothing, PageHead, Person, SectionTitle, Status } from "@/components/app/kit";
import { ShareLink } from "@/components/app/share-link";
import { Trouble } from "@/components/app/street";
import { CardSheet, type CardOf } from "./card-sheet";
import { employeesOf, refreshStaff, usePairs, useSites, useStaff, useUsualHours } from "./data";
import { UsualHoursSheet } from "./usual-hours-sheet";

export function StaffPage({ user, org }: { user: SafeUser; org: Org }) {
  const { data: staff } = useStaff();
  const { data: sites } = useSites();
  const { data: pairs } = usePairs();
  const { data: usual } = useUsualHours();
  const [, go] = useLocation();
  const wantsNew = new URLSearchParams(useSearch()).has("new");
  const [adding, setAdding] = useState<"employee" | "admin" | null>(wantsNew ? "employee" : null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [week, setWeek] = useState<SafeUser | null>(null);
  const [card, setCard] = useState<CardOf | null>(null);
  const [view, setView] = useState<"now" | "stopped">("now");
  useEffect(() => { if (wantsNew) go("/staff", { replace: true }); }, [wantsNew, go]);

  if (!staff || !pairs || !sites) return <Skeleton className="h-[60vh] w-full" />;
  const byName = (a: SafeUser, b: SafeUser) => fullName(a).localeCompare(fullName(b));
  const team = employeesOf(staff).sort(byName);
  const managers = staff.filter((u) => u.role === "admin" && u.isActive).sort(byName);
  const stopped = staff.filter((u) => !u.isActive).sort(byName);
  const waiting = team.filter((u) => u.setupPending).length;
  const sitesOf = (id: number) => pairs.filter((p) => p.userId === id).map((p) => sites.find((s) => s.id === p.locationId)?.name).filter((n): n is string => !!n);
  const open = staff.find((u) => u.id === openId);

  return (
    <>
      <PageHead title={team.length ? `${count(team.length, "person", "people")} on the team` : "Your team"} text={waiting ? `${waiting === 1 ? "One person hasn't" : `${waiting} people haven't`} set up yet.` : undefined}>
        <Button className="h-12" onClick={() => setAdding("employee")}><Plus />Add someone</Button>
      </PageHead>

      {stopped.length > 0 && <Choices label="Who to show" className="mt-6" value={view} onChange={setView} options={[{ value: "now", label: "On the team" }, { value: "stopped", label: `Stopped (${stopped.length})` }]} />}

      {view === "stopped" && stopped.length > 0 ? (
        <List className="mt-4" people={stopped} sitesOf={sitesOf} onOpen={setOpenId} />
      ) : (
        <>
          {team.length ? (
            <List className="mt-7" people={team} sitesOf={sitesOf} onOpen={setOpenId} />
          ) : (
            <Nothing className="mt-8" title="Nobody yet" text="Add someone with a name and an email. They set themselves up on their own phone in a couple of minutes.">
              <Button onClick={() => setAdding("employee")}>Add someone</Button>
            </Nothing>
          )}
          <div className="mt-14 flex items-end justify-between gap-4">
            <SectionTitle>Managers</SectionTitle>
            <Button variant="outline" onClick={() => setAdding("admin")}>Add a manager</Button>
          </div>
          <p className="mt-2 max-w-prose text-base text-muted-foreground">They see everything here and can change it. They don't clock in{CHARGING && ", and they're free"}.</p>
          <List className="mt-4" people={managers} you={user.id} onOpen={(id) => (id === user.id ? go("/settings#you") : setOpenId(id))} />
        </>
      )}

      {adding && <AddSheet role={adding} org={org} sites={sites} onClose={() => setAdding(null)} />}
      {open && (
        <PersonSheet
          key={open.id}
          person={open}
          sites={sites}
          siteIds={pairs.filter((p) => p.userId === open.id).map((p) => p.locationId)}
          onClose={() => setOpenId(null)}
          onWeek={() => { setWeek(open); setOpenId(null); }}
          onCard={() => { const from = startOfWeek(dateKeyOf(Date.now())); setCard({ person: open, from, to: addDays(from, 6) }); setOpenId(null); }}
        />
      )}
      {week && usual && <UsualHoursSheet person={week} usual={usual.contracts[week.id]} onClose={() => setWeek(null)} />}
      {card && <CardSheet of={card} onClose={() => setCard(null)} />}
    </>
  );
}

function List({ people, sitesOf, you, onOpen, className }: { people: SafeUser[]; sitesOf?: (id: number) => string[]; you?: number; onOpen: (id: number) => void; className?: string }) {
  return (
    <ul className={`border-t-2 border-foreground ${className ?? ""}`}>
      {people.map((p) => {
        const at = sitesOf?.(p.id) ?? [];
        const ways = [p.faceRegistered && "Face", p.pinEnabled && "PIN"].filter((w): w is string => !!w);
        return (
          <li key={p.id} className="border-b border-border">
            <button type="button" onClick={() => onOpen(p.id)} className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 py-3.5 text-left hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:grid-cols-[minmax(0,5fr)_minmax(0,4fr)_170px]">
              <span className="flex min-w-0 items-center gap-3.5">
                <Person name={fullName(p)} id={p.id} />
                <span className="min-w-0">
                  <span className="block truncate text-[17px] font-semibold leading-tight">{fullName(p)}{p.id === you && <span className="font-normal text-muted-foreground"> (you)</span>}</span>
                  <span className="block truncate text-[15px] text-muted-foreground">{p.email}</span>
                </span>
              </span>
              <span className="hidden truncate text-[15px] text-muted-foreground md:block">{sitesOf ? (at.length ? list(at) : "Can clock in anywhere") : ""}</span>
              <span className="text-right md:text-left">
                {!p.isActive ? <Status tone="quiet">Stopped</Status>
                  : p.setupPending ? <Status tone="waiting">Not set up yet</Status>
                  : p.role === "admin" ? null
                  : ways.length ? <span className="text-[15px] text-muted-foreground">{list(ways)}</span>
                  : <Status tone="late">No face or PIN</Status>}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function SiteChecks({ sites, value, onChange }: { sites: Location[]; value: number[]; onChange: (ids: number[]) => void }) {
  if (sites.length === 0) return null;
  return (
    <fieldset>
      <legend className="text-[15px] font-semibold">Where they work</legend>
      <div className="mt-1.5">
        {sites.map((s) => (
          <label key={s.id} className="flex min-h-[2.9rem] cursor-pointer items-center gap-3 text-base">
            <Checkbox checked={value.includes(s.id)} onCheckedChange={(v) => onChange(v === true ? [...value, s.id] : value.filter((id) => id !== s.id))} />
            {s.name}
          </label>
        ))}
      </div>
      <p className="text-sm leading-snug text-muted-foreground">{value.length ? "They can only clock in from inside the boundary of the ones you tick." : "Tick none and they can clock in from anywhere."}</p>
    </fieldset>
  );
}

function AddSheet({ role: startRole, org, sites, onClose }: { role: "employee" | "admin"; org: Org; sites: Location[]; onClose: () => void }) {
  const blank = { firstName: "", lastName: "", email: "" };
  const [form, setForm] = useState(blank);
  const [role, setRole] = useState(startRole);
  const [at, setAt] = useState<number[]>(sites.length === 1 ? [sites[0].id] : []);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const add = useMutation({
    mutationFn: (): Promise<{ user: SafeUser; setupUrl: string; emailSent: boolean }> => apiRequest("/api/employees", { method: "POST", body: { ...form, role, locationIds: role === "employee" ? at : [] } }),
    onSuccess: () => refreshStaff(),
  });
  const submit = (e: FormEvent) => { e.preventDefault(); add.mutate(); };
  const added = add.data;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        {added ? (
          <>
            <DialogHeader>
              <DialogTitle>{added.user.firstName}'s on the team</DialogTitle>
              <DialogDescription>{added.emailSent ? `We've emailed ${added.user.email} a link to set up. It works for 14 days.` : `The email to ${added.user.email} didn't go out, so give them this link yourself. It works for 14 days.`}</DialogDescription>
            </DialogHeader>
            <ShareLink url={added.setupUrl} title={`Set-up link for ${added.user.firstName}`} scan={`Is ${added.user.firstName} with you now? Point their phone's camera at this and they can set up on the spot.`} message={`Set up Clock-In Pro for ${org.name}:`} />
            <div className="flex flex-wrap gap-2.5 [&>*]:flex-1">
              <Button className="h-12" onClick={() => { setForm(blank); add.reset(); }}>Add someone else</Button>
              <Button variant="outline" className="h-12" onClick={onClose}>Done</Button>
            </div>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{role === "admin" ? "Add a manager" : "Add someone"}</DialogTitle>
              <DialogDescription>{role === "admin" ? "They'll choose a password from the link we send, then see everything you see." : "They'll choose a password and how they clock in from the link we send."}</DialogDescription>
            </DialogHeader>
            <form onSubmit={submit} className="space-y-4">
              <Choices label="What they are" value={role} onChange={setRole} options={[{ value: "employee", label: "Staff" }, { value: "admin", label: "Manager" }]} />
              <div className="grid grid-cols-2 gap-3">
                <Field label="First name">{(id) => <Input id={id} required maxLength={60} autoComplete="off" value={form.firstName} onChange={set("firstName")} />}</Field>
                <Field label="Last name">{(id) => <Input id={id} required maxLength={60} autoComplete="off" value={form.lastName} onChange={set("lastName")} />}</Field>
              </div>
              <Field label="Their email">{(id) => <Input id={id} type="email" required autoComplete="off" autoCapitalize="off" value={form.email} onChange={set("email")} />}</Field>
              {role === "employee" && <SiteChecks sites={sites} value={at} onChange={setAt} />}
              <Trouble>{add.isError && cleanError(add.error)}</Trouble>
              <Button type="submit" className="h-12 w-full" disabled={add.isPending}>{add.isPending ? "Adding" : "Add and send the link"}</Button>
              {CHARGING && <p className="text-sm text-muted-foreground">{role === "admin" ? "Managers are free." : `${pounds(PRICE.monthly)} a month each once your free month is over, or ${pounds(PRICE.annual)} if you pay yearly.`}</p>}
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function PersonSheet({ person, sites, siteIds, onClose, onWeek, onCard }: { person: SafeUser; sites: Location[]; siteIds: number[]; onClose: () => void; onWeek: () => void; onCard: () => void }) {
  const { toast } = useToast();
  const [form, setForm] = useState({ firstName: person.firstName, lastName: person.lastName, email: person.email });
  const [at, setAt] = useState(siteIds);
  const [asking, setAsking] = useState<"stop" | "delete" | null>(null);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const failed = (e: unknown) => toast({ title: "That didn't work", description: cleanError(e), variant: "destructive" });
  const staff = person.role === "employee";

  const changed = form.firstName !== person.firstName || form.lastName !== person.lastName || form.email !== person.email || [...at].sort().join() !== [...siteIds].sort().join();
  const save = useMutation({
    mutationFn: () => apiRequest(`/api/employees/${person.id}`, { method: "PATCH", body: { ...form, ...(staff ? { locationIds: at } : {}) } }),
    onSuccess: () => { refreshStaff(); toast({ title: "Saved" }); onClose(); },
  });
  const link = useMutation({
    mutationFn: (sendEmail: boolean): Promise<{ setupUrl: string; emailSent: boolean }> => apiRequest(`/api/employees/${person.id}/setup-link`, { method: "POST", body: { sendEmail } }),
    onSuccess: (r, sendEmail) => { if (sendEmail) toast(r.emailSent ? { title: `Sent to ${person.email}` } : { title: "The email didn't go out", description: "Use the code or copy the link instead.", variant: "destructive" }); },
    onError: failed,
  });
  const reset = useMutation({ mutationFn: () => apiRequest(`/api/employees/${person.id}/password-reset`, { method: "POST" }), onSuccess: () => toast({ title: `Sent to ${person.email}`, description: "The link in it works for an hour." }), onError: failed });
  const active = useMutation({
    mutationFn: (isActive: boolean) => apiRequest(`/api/employees/${person.id}`, { method: "PATCH", body: { isActive } }),
    onSuccess: (_r, on) => { refreshStaff(); toast({ title: on ? `${person.firstName}'s back on the team` : `${person.firstName}'s account is stopped` }); onClose(); },
    onError: (e) => { setAsking(null); failed(e); },
  });
  const remove = useMutation({
    mutationFn: () => apiRequest(`/api/employees/${person.id}`, { method: "DELETE" }),
    onSuccess: () => { refreshStaff(); toast({ title: `${fullName(person)} has been deleted` }); onClose(); },
    onError: (e) => { setAsking(null); failed(e); },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(); };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <div className="flex items-center gap-3.5">
            <Person name={fullName(person)} id={person.id} className="h-14 w-14 text-xl" />
            <DialogTitle>{fullName(person)}</DialogTitle>
          </div>
          <DialogDescription className="sr-only">{person.email}</DialogDescription>
        </DialogHeader>

        {!person.isActive ? (
          <>
            <p className="text-base leading-relaxed text-muted-foreground">{person.firstName} can't sign in{CHARGING && ", and you're not paying for them"}. Their hours are still here. If they come back they'll need to set up their face or PIN again.</p>
            <div className="flex flex-wrap gap-2.5 [&>*]:flex-1">
              <Button className="h-12" disabled={active.isPending} onClick={() => active.mutate(true)}>Bring them back</Button>
              <Button variant="outline" className="h-12 text-destructive" onClick={() => setAsking("delete")}>Delete for good</Button>
            </div>
          </>
        ) : (
          <>
            {person.setupPending && (
              link.data ? (
                <ShareLink url={link.data.setupUrl} title={`Set-up link for ${person.firstName}`} scan={`Point ${person.firstName}'s phone at this, or send them the link. It works for 14 days, and any older one has stopped.`} message="Set up Clock-In Pro:" />
              ) : (
                <div className="rounded-3xl border border-border bg-card p-5">
                  <p className="text-base leading-relaxed">{person.firstName} hasn't opened the set-up link yet.</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button disabled={link.isPending} onClick={() => link.mutate(false)}>Show a code to scan</Button>
                    <Button variant="outline" disabled={link.isPending} onClick={() => link.mutate(true)}>Email it again</Button>
                  </div>
                </div>
              )
            )}
            {staff && !person.setupPending && (
              <div className="flex flex-wrap gap-2.5 [&>*]:flex-1">
                <Button variant="outline" className="h-12" onClick={onWeek}>Usual week</Button>
                <Button variant="outline" className="h-12" onClick={onCard}>Time card</Button>
              </div>
            )}
            <form onSubmit={submit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <Field label="First name">{(id) => <Input id={id} required maxLength={60} value={form.firstName} onChange={set("firstName")} />}</Field>
                <Field label="Last name">{(id) => <Input id={id} required maxLength={60} value={form.lastName} onChange={set("lastName")} />}</Field>
              </div>
              <Field label="Email" hint="They sign in with this.">{(id) => <Input id={id} type="email" required value={form.email} onChange={set("email")} />}</Field>
              {staff && <SiteChecks sites={sites} value={at} onChange={setAt} />}
              <Trouble>{save.isError && cleanError(save.error)}</Trouble>
              <Button type="submit" className="h-12 w-full" disabled={!changed || save.isPending}>Save</Button>
            </form>
            <div className="flex flex-wrap gap-x-6 gap-y-3 border-t border-border pt-4 text-[15px] [&>button]:font-semibold [&>button]:underline [&>button]:decoration-2 [&>button]:underline-offset-4">
              {staff && person.setupPending && <button type="button" onClick={onWeek}>Usual week</button>}
              {!person.setupPending && <button type="button" disabled={reset.isPending} onClick={() => reset.mutate()}>Send a password reset</button>}
              {staff && <button type="button" className="text-destructive" onClick={() => setAsking("stop")}>{person.firstName}'s leaving</button>}
            </div>
          </>
        )}

        <ConfirmDialog
          open={asking === "stop"}
          onOpenChange={(o) => !o && setAsking(null)}
          title={`Stop ${person.firstName}'s account?`}
          description={`They're signed out straight away${CHARGING ? " and come off your bill" : ""}. Their face and PIN are deleted. Their hours stay, so you can still pay them for what they've worked.`}
          confirmLabel="Stop their account"
          destructive
          pending={active.isPending}
          onConfirm={() => active.mutate(false)}
        />
        <ConfirmDialog
          open={asking === "delete"}
          onOpenChange={(o) => !o && setAsking(null)}
          title={`Delete ${person.firstName} for good?`}
          description="All their hours and shifts go too, and nobody can get them back. Download their hours first: employers have to keep records that show the minimum wage was paid for six years."
          confirmLabel="Delete everything"
          cancelLabel="Keep them"
          destructive
          pending={remove.isPending}
          onConfirm={() => remove.mutate()}
        />
      </DialogContent>
    </Dialog>
  );
}
