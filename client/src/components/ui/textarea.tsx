import { forwardRef, type ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { fieldStyle } from "./input";

const Textarea = forwardRef<HTMLTextAreaElement, ComponentProps<"textarea">>(({ className, ...props }, ref) => (
  <textarea className={cn(fieldStyle, "min-h-[84px] py-2.5", className)} ref={ref} {...props} />
));
Textarea.displayName = "Textarea";

export { Textarea };
