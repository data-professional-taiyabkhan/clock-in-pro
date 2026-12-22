import { Redirect, Route, Switch } from "wouter";
import { CalendarDays, MapPin, ReceiptText, Settings, Sun, UsersRound } from "lucide-react";
import type { SafeUser } from "@/lib/types";
import { useOrg } from "@/lib/session";
import { Frame, Waiting, WorkplaceName, type Tab } from "@/components/app/frame";
import { ThemeToggle } from "@/components/theme-toggle";
import { BillingNotice } from "./billing-notice";
import { HoursPage } from "./hours";
import { RotaPage } from "./rota";
import { SettingsPage } from "./settings";
import { SitesPage } from "./sites";
import { StaffPage } from "./staff";
import { TodayPage } from "./today";

const TABS: Tab[] = [
  { href: "/", label: "Today", icon: Sun },
  { href: "/rota", label: "Rota", icon: CalendarDays },
  { href: "/staff", label: "Staff", icon: UsersRound },
  { href: "/hours", label: "Hours", icon: ReceiptText },
  { href: "/sites", label: "Sites", icon: MapPin },
  { href: "/settings", label: "Settings", icon: Settings },
];

export default function ManagerApp({ user }: { user: SafeUser }) {
  const { data: org } = useOrg();
  if (!org) return <Waiting />;
  return (
    <Frame tabs={TABS} title={<WorkplaceName org={org} />} right={<ThemeToggle />} banner={<BillingNotice />}>
      <Switch>
        <Route path="/rota"><RotaPage /></Route>
        <Route path="/staff"><StaffPage user={user} org={org} /></Route>
        <Route path="/hours"><HoursPage /></Route>
        <Route path="/sites"><SitesPage /></Route>
        <Route path="/settings"><SettingsPage user={user} org={org} /></Route>
        <Route path="/"><TodayPage org={org} /></Route>
        <Route><Redirect to="/" /></Route>
      </Switch>
    </Frame>
  );
}
