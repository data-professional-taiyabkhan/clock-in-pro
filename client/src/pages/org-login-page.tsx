import { Link, useParams } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { SignInForm } from "@/components/auth/sign-in-form";
import { Waiting } from "@/components/app/frame";
import { Street, StreetTitle } from "@/components/app/street";
import { Button } from "@/components/ui/button";
import { colourOf, typeOn } from "@/lib/colour";
import type { PublicOrg } from "@/lib/session";

/** Where a workplace's staff sign in: their name over the door, their colours. */
export default function OrgLoginPage() {
  const { slug = "" } = useParams<{ slug: string }>();
  const { data: org, isLoading } = useQuery<PublicOrg>({ queryKey: [`/api/org/${encodeURIComponent(slug)}`] });
  if (isLoading) return <Waiting />;

  if (!org) {
    return (
      <Street name="Nobody's here">
        <StreetTitle text={<>We don't know a workplace called <b className="text-foreground">{slug}</b>. Check the link your manager gave you, or ask them to send it again.</>}>We can't find that page</StreetTitle>
        <Button asChild size="lg" variant="outline" className="mt-7"><Link href="/login">Manager sign-in</Link></Button>
      </Street>
    );
  }

  const colour = colourOf(org);
  return (
    <Street name={org.name} colour={colour} logoUrl={org.logoUrl} photoUrl={org.wallpaperUrl} theirs>
      <SignInForm
        organizationId={org.id}
        buttonStyle={{ backgroundColor: colour, color: typeOn(colour) }}
        title={<StreetTitle text={org.welcomeMessage || "Sign in to clock in and see your shifts."}>{org.welcomeTitle || org.name}</StreetTitle>}
      >
        <p>First time? Open the set-up link your manager gave you.</p>
      </SignInForm>
    </Street>
  );
}
