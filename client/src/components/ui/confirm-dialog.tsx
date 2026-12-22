import type { ReactNode } from "react";
import * as Alert from "@radix-ui/react-alert-dialog";
import { Button } from "@/components/ui/button";
import { overlayStyle, sheetStyle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  pending?: boolean;
}

export function ConfirmDialog({ open, onOpenChange, title, description, confirmLabel, cancelLabel = "Cancel", destructive, onConfirm, pending }: ConfirmDialogProps) {
  return (
    <Alert.Root open={open} onOpenChange={onOpenChange}>
      <Alert.Portal>
        <Alert.Overlay className={overlayStyle} />
        <Alert.Content className={cn(sheetStyle, "sm:max-w-md")}>
          <Alert.Title className="text-balance font-brand text-[2rem] font-extrabold leading-[1.02]">{title}</Alert.Title>
          <Alert.Description className={cn("mt-2.5 text-base leading-relaxed text-muted-foreground", !description && "sr-only")}>{description ?? title}</Alert.Description>
          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row-reverse">
            <Button size="default" className="h-12 sm:flex-1" variant={destructive ? "destructive" : "default"} disabled={pending} onClick={onConfirm}>
              {pending ? "One moment" : confirmLabel}
            </Button>
            <Alert.Cancel asChild>
              <Button variant="outline" className="h-12 sm:flex-1" disabled={pending}>{cancelLabel}</Button>
            </Alert.Cancel>
          </div>
        </Alert.Content>
      </Alert.Portal>
    </Alert.Root>
  );
}
