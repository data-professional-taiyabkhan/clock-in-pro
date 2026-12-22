import { forwardRef, type ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** 16px text, so iPhones don't zoom in when you tap into it. */
export const fieldStyle =
  "w-full rounded-xl border border-input bg-card px-3.5 text-base text-foreground placeholder:text-muted-foreground/70 focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-destructive";

const Input = forwardRef<HTMLInputElement, ComponentProps<"input">>(({ className, type, ...props }, ref) => (
  <input type={type} className={cn(fieldStyle, "h-12", className)} ref={ref} {...props} />
));
Input.displayName = "Input";

export { Input };
