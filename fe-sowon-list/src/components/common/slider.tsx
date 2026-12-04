import type { RefAttributes } from "react";
import { type ComponentPropsWithoutRef, type ComponentRef } from "react";
import {
  Root as SliderPrimitiveRoot,
  Track as SliderPrimitiveTrack,
  Range as SliderPrimitiveRange,
  Thumb as SliderPrimitiveThumb,
} from "@radix-ui/react-slider";

import { cn } from "@/lib/utils";

export const Slider = ({
  ref,
  className,
  ...props
}: ComponentPropsWithoutRef<typeof SliderPrimitiveRoot> &
  RefAttributes<ComponentRef<typeof SliderPrimitiveRoot>>) => (
  <SliderPrimitiveRoot
    ref={ref}
    className={cn("relative flex w-full touch-none select-none items-center", className)}
    {...props}
  >
    <SliderPrimitiveTrack className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-primary/20">
      <SliderPrimitiveRange className="absolute h-full bg-primary" />
    </SliderPrimitiveTrack>
    <SliderPrimitiveThumb className="block h-4 w-4 rounded-full border border-primary/50 bg-background shadow transition-colors focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50" />
  </SliderPrimitiveRoot>
);
Slider.displayName = SliderPrimitiveRoot.displayName;
