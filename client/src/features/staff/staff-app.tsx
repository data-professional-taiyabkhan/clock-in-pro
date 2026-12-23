import { useCallback, useEffect, useState } from "react";
import { Redirect, Route, Switch } from "wouter";
import { CalendarDays, Clock3, ReceiptText, UserRound } from "lucide-react";
import type { SafeUser } from "@/lib/types";
import { whenIdle } from "@/lib/ahead";
import { useOrg } from "@/lib/session";
import { rememberWorkplace } from "@/lib/install";
import { DemoStrip } from "@/components/app/demo-strip";
import { Frame, Waiting, WorkplaceName, type Tab } from "@/components/app/frame";
import { ClockTab } from "./clock";
import { staffAhead } from "./data";
import { HoursTab } from "./hours";
import { MeTab } from "./me";
import { SetUp } from "./set-up";
import { ShiftsTab } from "./shifts";

const TABS: Tab[] = [
  { href: "/", label: "Clock", icon: Clock3 },
  { href: "/shifts", label: "Shifts", icon: CalendarDays },
  { href: "/hours", label: "Hours", icon: ReceiptText },
  { href: "/me", label: "Me", icon: UserRound },
];

export default function StaffApp({ user }: { user: SafeUser }) {
  const { data: org } = useOrg();
  const nothingSet = !user.faceRegistered && !user.pinEnabled;
  // Stays on through every step, even once a PIN or a face is saved, until they press "Go to the clock"
  const [settingUp, setSettingUp] = useState<"choose" | "agree" | null>(nothingSet ? "choose" : null);
  useEffect(() => { if (nothingSet) setSettingUp((s) => s ?? "choose"); }, [nothingSet]);
  useEffect(() => { if (org && !org.demo) rememberWorkplace(org.slug); }, [org]);
  useEffect(() => whenIdle(staffAhead()), []);
  const setUpFace = useCallback(() => setSettingUp("agree"), []);
  const done = useCallback(() => setSettingUp(null), []);

  if (!org) return <Waiting />;

  if (settingUp) {
    return (
      <div className="flex min-h-[100dvh] flex-col px-4 pb-10 sm:px-6">
        <header className="mx-auto flex h-16 w-full max-w-md items-center"><WorkplaceName org={org} /></header>
        <main className="flex flex-1 flex-col pt-4 sm:justify-center sm:pt-0">
          <SetUp firstName={user.firstName} workplace={org.name} start={settingUp} hasPin={!!user.pinEnabled} hasFace={user.faceRegistered} faces={org.faceCheck} onDone={done} onLater={nothingSet ? undefined : done} />
        </main>
      </div>
    );
  }

  return (
    <Frame tabs={TABS} title={<WorkplaceName org={org} />} strip={org.demo && <DemoStrip as="staff" />} narrow>
      <Switch>
        <Route path="/shifts"><ShiftsTab /></Route>
        <Route path="/hours"><HoursTab user={user} /></Route>
        <Route path="/me"><MeTab user={user} org={org} onSetUpFace={setUpFace} /></Route>
        <Route path="/"><ClockTab user={user} org={org} onSetUpFace={setUpFace} /></Route>
        <Route><Redirect to="/" /></Route>
      </Switch>
    </Frame>
  );
}
