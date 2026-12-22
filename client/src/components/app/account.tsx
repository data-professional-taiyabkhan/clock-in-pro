import { useState, type FormEvent, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTheme } from "next-themes";
import { apiRequest } from "@/lib/queryClient";
import { cleanError } from "@/lib/types";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Choices, Field } from "@/components/app/kit";
import { cn } from "@/lib/utils";

/** One setting: what it is, how it stands, and what you can do about it. */
export const Row = ({ title, text, children, className }: { title: ReactNode; text?: ReactNode; children?: ReactNode; className?: string }) => (
  <div className={cn("flex flex-col gap-3 border-b border-border py-5 last:border-0 sm:flex-row sm:items-center sm:justify-between sm:gap-8", className)}>
    <div className="min-w-0">
      <p className="text-[17px] font-semibold leading-snug">{title}</p>
      {text && <p className="mt-1 max-w-prose text-[15px] leading-relaxed text-muted-foreground">{text}</p>}
    </div>
    {children && <div className="flex shrink-0 flex-wrap gap-2">{children}</div>}
  </div>
);

export function ThemeRow() {
  const { theme, setTheme } = useTheme();
  return (
    <Row title="Day or night" text="Auto follows your phone or computer.">
      <Choices label="Day or night" value={(theme ?? "system") as "system" | "light" | "dark"} onChange={setTheme} options={[{ value: "system", label: "Auto" }, { value: "light", label: "Day" }, { value: "dark", label: "Night" }]} />
    </Row>
  );
}

export function PasswordRow() {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const { toast } = useToast();
  const save = useMutation({
    mutationFn: () => apiRequest("/api/user/change-password", { method: "POST", body: { currentPassword: current, newPassword: next } }),
    onSuccess: () => { toggle(false); toast({ title: "Password changed" }); },
  });
  const toggle = (o: boolean) => { setOpen(o); if (!o) { setCurrent(""); setNext(""); save.reset(); } };
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(); };

  return (
    <Row title="Password">
      <Button variant="outline" onClick={() => setOpen(true)}>Change password</Button>
      <Dialog open={open} onOpenChange={toggle}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Change your password</DialogTitle>
            <DialogDescription>Use at least 8 characters.</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-4">
            <Field label="Current password" error={save.isError && /current password/i.test(cleanError(save.error)) ? cleanError(save.error) : undefined}>
              {(id, bad) => <Input id={id} aria-invalid={bad} type="password" autoComplete="current-password" required value={current} onChange={(e) => { setCurrent(e.target.value); save.reset(); }} />}
            </Field>
            <Field label="New password" error={save.isError && !/current password/i.test(cleanError(save.error)) ? cleanError(save.error) : undefined}>
              {(id, bad) => <Input id={id} aria-invalid={bad} type="password" autoComplete="new-password" required minLength={8} value={next} onChange={(e) => setNext(e.target.value)} />}
            </Field>
            <Button type="submit" className="h-12 w-full" disabled={save.isPending}>Save the new password</Button>
          </form>
        </DialogContent>
      </Dialog>
    </Row>
  );
}
