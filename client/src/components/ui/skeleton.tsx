import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/** Where something will be. It only shows if the wait is long enough to notice. */
export function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("skeleton rounded-xl bg-muted", className)} {...props} />;
}
