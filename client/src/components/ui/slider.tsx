import { forwardRef, type ComponentPropsWithoutRef, type ElementRef } from "react";
import * as SliderPrimitive from "@radix-ui/react-slider";
import { cn } from "@/lib/utils";

/** One thumb, big enough for one. */
const Slider = forwardRef<ElementRef<typeof SliderPrimitive.Root>, ComponentPropsWithoutRef<typeof SliderPrimitive.Root>>(
  ({ className, "aria-label": label, "aria-labelledby": labelledBy, ...props }, ref) => (
    <SliderPrimitive.Root ref={ref} className={cn("relative flex h-8 w-full touch-none select-none items-center", className)} {...props}>
      <SliderPrimitive.Track className="relative h-2.5 w-full grow overflow-hidden rounded-full bg-secondary">
        <SliderPrimitive.Range className="absolute h-full bg-[#3DDC97]" />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb aria-label={label} aria-labelledby={labelledBy} className="block h-8 w-8 cursor-grab rounded-full border-[3px] border-foreground bg-card active:cursor-grabbing focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/50" />
    </SliderPrimitive.Root>
  ),
);
Slider.displayName = "Slider";

export { Slider };
