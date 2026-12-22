import { useState } from "react";
import { Link } from "wouter";
import { useMutation } from "@tanstack/react-query";
import type { SafeUser } from "@/lib/types";
import { cleanError, fullName } from "@/lib/types";
import { apiRequest } from "@/lib/queryClient";
import { refresh, signOut, type Org } from "@/lib/session";
import { list } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { PasswordRow, Row, ThemeRow } from "@/components/app/account";
import { Person, SectionTitle } from "@/components/app/kit";
import { PinSetUp } from "@/components/face/pin-screen";
import { HomeScreen } from "./set-up";
import { useMySites } from "./data";

export function MeTab({ user, org, onSetUpFace }: { user: SafeUser; org: Org; onSetUpFace: () => void }) {
  const { toast } = useToast();
  const { data: sites } = useMySites();
  const [pinOpen, setPinOpen] = useState(false);
  const [removing, setRemoving] = useState<"face" | "pin" | null>(null);

  const remove = useMutation({
    mutationFn: (what: "face" | "pin") => apiRequest(what === "face" ? "/api/user/face-data" : "/api/user/pin", { method: "DELETE" }),
    onSuccess: async (_r, what) => {
      await refresh("/api/user");
      setRemoving(null);
      toast({ title: what === "face" ? "Your face has been deleted" : "Your PIN has been deleted" });
    },
    onError: (e) => { setRemoving(null); toast({ title: "That didn't work", description: cleanError(e), variant: "destructive" }); },
  });

  const { faceRegistered: face, pinEnabled: pin } = user;
  const only = (face && !pin) || (!face && pin);

  return (
    <>
      <div className="flex items-center gap-4">
        <Person name={fullName(user)} id={user.id} className="h-16 w-16 text-2xl" />
        <div className="min-w-0">
          <h1 className="one-line font-brand text-[2.6rem] font-extrabold leading-none">{fullName(user)}</h1>
          <p className="mt-1 truncate text-base text-muted-foreground">{user.email}</p>
        </div>
      </div>

      <HomeScreen className="mt-7" />

      <SectionTitle className="mt-10">Clocking in</SectionTitle>
      <div className="mt-2 border-t-2 border-foreground">
        {(org.faceCheck || face) && <Row title="Your face" text={face ? "Set up. We keep a list of numbers that describes it, not a photo." : "Not set up. It's optional, and a PIN works just as well."}>
          <Button variant="outline" onClick={onSetUpFace}>{face ? "Set up again" : "Set up"}</Button>
          {face && <Button variant="outline" className="text-destructive" onClick={() => setRemoving("face")}>Delete</Button>}
        </Row>}
        <Row title="Your PIN" text={pin ? "Set up. Nobody can see it, not even your manager." : org.faceCheck ? "Not set up. It's handy for when the camera won't play." : "Not set up yet."}>
          <Button variant="outline" onClick={() => setPinOpen(true)}>{pin ? "Change" : "Choose one"}</Button>
          {pin && <Button variant="outline" className="text-destructive" onClick={() => setRemoving("pin")}>Delete</Button>}
        </Row>
        {sites && (
          <Row
            title="Where you can clock in"
            text={sites.length === 0 ? "Anywhere. Your manager hasn't set a place for you." : `At ${list(sites.map((s) => s.name))}. Your phone only tells us where you are when you clock in or out.`}
          />
        )}
      </div>

      <SectionTitle className="mt-10">Your account</SectionTitle>
      <div className="mt-2 border-t-2 border-foreground">
        <PasswordRow />
        <ThemeRow />
        <Row title="Your data" text="What we keep about you, why, and how long for.">
          <Button variant="outline" asChild><Link href="/privacy">Read the privacy notice</Link></Button>
        </Row>
        <Row title={`Signed in at ${org.name}`}>
          <Button variant="outline" onClick={() => signOut(`/org/${org.slug}`)}>Sign out</Button>
        </Row>
      </div>

      {pinOpen && <PinSetUp backup={face} onDone={() => { refresh("/api/user"); setPinOpen(false); }} onClose={() => setPinOpen(false)} />}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={removing === "face" ? "Delete your face?" : "Delete your PIN?"}
        description={only ? "It's the only way you've set up, so you'd need to choose another before you can clock in again." : `You'll clock in with your ${removing === "face" ? "PIN" : "face"} from now on.`}
        confirmLabel="Delete it"
        cancelLabel="Keep it"
        destructive
        pending={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing)}
      />
    </>
  );
}
