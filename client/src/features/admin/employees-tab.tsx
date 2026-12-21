import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Copy, MailCheck, MailWarning, MoreHorizontal, ScanFace, Trash2, UserMinus, UserPlus, UserRoundCheck, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { AvatarInitials } from "@/components/ui/avatar-initials";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { cleanError, fullName, type SafeUser } from "@/lib/types";
import { useAssignments, useEmployees } from "./use-admin-data";

export function EmployeesTab({ currentUserId }: { currentUserId: number }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data: employees = [], isLoading } = useEmployees();
  const { data: assignments = [] } = useAssignments();
  const [createOpen, setCreateOpen] = useState(false);
  const [created, setCreated] = useState<{
    user: SafeUser;
    defaultPassword: string;
    loginUrl: string;
    emailRequested: boolean;
    emailSent: boolean;
  } | null>(null);
  const [sendEmail, setSendEmail] = useState(true);
  const [toDelete, setToDelete] = useState<SafeUser | null>(null);
  const [toDeactivate, setToDeactivate] = useState<SafeUser | null>(null);

  const createMutation = useMutation({
    mutationFn: async (data: { firstName: string; lastName: string; email: string; sendEmail: boolean }) =>
      apiRequest("/api/employees", { method: "POST", body: { ...data, role: "employee" } }),
    onSuccess: (result, variables) => {
      queryClient.invalidateQueries({ queryKey: ["/api/employees"] });
      queryClient.invalidateQueries({ queryKey: ["/api/billing/status"] });
      setCreateOpen(false);
      setCreated({
        user: result.user,
        defaultPassword: result.defaultPassword,
        loginUrl: result.loginUrl || `${window.location.origin}/login`,
        emailRequested: variables.sendEmail,
        emailSent: Boolean(result.emailSent),
      });
    },
    onError: (e) => toast({ title: "Couldn't create employee", description: cleanError(e), variant: "destructive" }),
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/employees"] });
    queryClient.invalidateQueries({ queryKey: ["/api/employee-locations"] });
    queryClient.invalidateQueries({ queryKey: ["/api/billing/status"] });
    queryClient.invalidateQueries({ queryKey: ["/api/rota"] });
    queryClient.invalidateQueries({ queryKey: ["/api/dashboard/today"] });
  };

  const statusMutation = useMutation({
    mutationFn: async ({ id, isActive }: { id: number; isActive: boolean }) => apiRequest(`/api/employees/${id}`, { method: "PATCH", body: { isActive } }),
    onSuccess: (_r, v) => {
      refresh();
      setToDeactivate(null);
      toast({ title: v.isActive ? "Employee reactivated" : "Employee deactivated", description: v.isActive ? "They can sign in again. They will need to set up face or PIN clock-in afresh." : "They can no longer sign in and are no longer billed. Their history is kept." });
    },
    onError: (e) => toast({ title: "Couldn't update employee", description: cleanError(e), variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => apiRequest(`/api/employees/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      refresh();
      setToDelete(null);
      toast({ title: "Employee deleted permanently" });
    },
    onError: (e) => toast({ title: "Couldn't delete employee", description: cleanError(e), variant: "destructive" }),
  });

  const sorted = [...employees].sort((a, b) => (a.role === b.role ? fullName(a).localeCompare(fullName(b)) : a.role === "admin" ? -1 : 1));

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5 text-primary" /> Employees
          </CardTitle>
          <CardDescription>Everyone in your organisation. Only active employees are billed; admins are free.</CardDescription>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <UserPlus className="h-4 w-4" /> Add employee
        </Button>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="space-y-2">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : sorted.length === 0 ? (
          <EmptyState icon={<Users />} title="No employees yet" description="Add your first employee or send an invitation from the Invitations tab." action={<Button onClick={() => setCreateOpen(true)}>Add employee</Button>} />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Person</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Face</TableHead>
                  <TableHead>Sites</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sorted.map((emp) => {
                  const sites = assignments.filter((a) => a.userId === emp.id).map((a) => a.location);
                  return (
                    <TableRow key={emp.id} className={!emp.isActive ? "opacity-60" : undefined}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <AvatarInitials name={fullName(emp)} className={!emp.isActive ? "grayscale" : undefined} />
                          <div className="min-w-0">
                            <p className="truncate font-medium">{fullName(emp)}</p>
                            <p className="truncate text-xs text-muted-foreground">{emp.email}</p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={emp.role === "admin" ? "default" : "secondary"} className="capitalize">
                          {emp.role}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {emp.faceRegistered ? (
                          <span className="inline-flex items-center gap-1 text-sm text-success">
                            <ScanFace className="h-4 w-4" /> Registered
                          </span>
                        ) : (
                          <span className="text-sm text-muted-foreground">Not set up</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {sites.length ? (
                          <div className="flex flex-wrap gap-1">
                            {sites.map((s) => (
                              <span key={s.id} className="rounded-md bg-muted px-2 py-0.5 text-xs">
                                {s.name}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">Any location</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className={emp.isActive ? "border-success/40 text-success" : "border-border text-muted-foreground"}>
                          {emp.isActive ? "Active" : "Inactive"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {emp.role !== "admin" && emp.id !== currentUserId && (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" aria-label="Employee actions">
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              {emp.isActive ? (
                                <DropdownMenuItem onSelect={() => setToDeactivate(emp)}>
                                  <UserMinus /> Deactivate
                                </DropdownMenuItem>
                              ) : (
                                <DropdownMenuItem onSelect={() => statusMutation.mutate({ id: emp.id, isActive: true })}>
                                  <UserRoundCheck /> Reactivate
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuSeparator />
                              <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setToDelete(emp)}>
                                <Trash2 /> Delete permanently
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>

      {/* Create */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add employee</DialogTitle>
            <DialogDescription>We create their account with a temporary password. They sign in at your organisation's link.</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              createMutation.mutate({
                firstName: String(fd.get("firstName") || "").trim(),
                lastName: String(fd.get("lastName") || "").trim(),
                email: String(fd.get("email") || "").trim().toLowerCase(),
                sendEmail,
              });
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="firstName">First name</Label>
                <Input id="firstName" name="firstName" placeholder="Amara" required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="lastName">Last name</Label>
                <Input id="lastName" name="lastName" placeholder="Okafor" required />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input id="email" name="email" type="email" placeholder="amara@company.com" required />
            </div>
            <label htmlFor="sendEmail" className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-muted/40 p-3">
              <Checkbox id="sendEmail" checked={sendEmail} onCheckedChange={(v) => setSendEmail(v === true)} className="mt-0.5" />
              <span className="text-sm">
                <span className="font-medium">Email them their sign-in details</span>
                <span className="block text-xs text-muted-foreground">Their sign-in link and temporary password, sent from Clock-In Pro. You'll also see the password on the next screen.</span>
              </span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? "Creating…" : "Create employee"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Created → show temporary password once */}
      <Dialog open={!!created} onOpenChange={(o) => !o && setCreated(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{created ? fullName(created.user) : ""} added</DialogTitle>
            <DialogDescription>The password is shown only once here. They should change it after signing in.</DialogDescription>
          </DialogHeader>
          {created && (
            <div className="min-w-0 space-y-3">
              {created.emailRequested &&
                (created.emailSent ? (
                  <div className="flex items-start gap-2.5 rounded-xl border border-success/30 bg-success/10 p-3 text-sm">
                    <MailCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                    <span>Sign-in details emailed to <span className="font-medium">{created.user.email}</span>.</span>
                  </div>
                ) : (
                  <div className="flex items-start gap-2.5 rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm">
                    <MailWarning className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                    <span>We couldn't send the email. Share the details below with them yourself.</span>
                  </div>
                ))}
              <CopyRow label="Email" value={created.user.email} />
              <CopyRow label="Temporary password" value={created.defaultPassword} mono />
              <CopyRow label="Sign-in link" value={created.loginUrl} />
            </div>
          )}
          <div className="flex justify-end">
            <Button onClick={() => setCreated(null)}>Done</Button>
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!toDeactivate}
        onOpenChange={(o) => !o && setToDeactivate(null)}
        title={`Deactivate ${toDeactivate ? fullName(toDeactivate) : "employee"}?`}
        description="They can no longer sign in or clock in and stop counting towards your bill from today. Their face and PIN data is wiped; attendance history is kept. You can reactivate them later."
        confirmLabel="Deactivate"
        pending={statusMutation.isPending}
        onConfirm={() => toDeactivate && statusMutation.mutate({ id: toDeactivate.id, isActive: false })}
      />
      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={`Permanently delete ${toDelete ? fullName(toDelete) : "employee"}?`}
        description="This erases their account, attendance history, shifts, consent records and biometric data. It cannot be undone. If you only need to stop them clocking in, use Deactivate instead."
        confirmLabel="Delete permanently"
        destructive
        pending={deleteMutation.isPending}
        onConfirm={() => toDelete && deleteMutation.mutate(toDelete.id)}
      />
    </Card>
  );
}

export function CopyRow({ label, value, mono, hint }: { label: string; value: string; mono?: boolean; hint?: string }) {
  const { toast } = useToast();
  return (
    <div className="min-w-0 overflow-hidden rounded-xl border border-border bg-muted/40 p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="mt-1 flex items-center gap-2">
        <code className={`min-w-0 flex-1 truncate text-sm ${mono ? "font-mono" : ""}`}>{value}</code>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="h-8 w-8 shrink-0"
          onClick={() => {
            navigator.clipboard.writeText(value);
            toast({ title: "Copied" });
          }}
        >
          <Copy className="h-4 w-4" />
        </Button>
      </div>
      {hint && <p className="mt-1 text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}
