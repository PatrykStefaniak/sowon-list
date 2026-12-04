import type { RefAttributes } from "react";
import { type ComponentPropsWithoutRef, type ComponentRef } from "react";
import {
  Root as ScrollAreaPrimitiveRoot,
  Viewport as ScrollAreaPrimitiveViewport,
  Corner as ScrollAreaPrimitiveCorner,
  ScrollAreaScrollbar as ScrollAreaPrimitiveScrollAreaScrollbar,
  ScrollAreaThumb as ScrollAreaPrimitiveScrollAreaThumb,
} from "@radix-ui/react-scroll-area";

import { cn } from "@/lib/utils";

export const ScrollArea = ({
  ref,
  className,
  children,
  ...props
}: ComponentPropsWithoutRef<typeof ScrollAreaPrimitiveRoot> &
  RefAttributes<ComponentRef<typeof ScrollAreaPrimitiveRoot>>) => (
  <ScrollAreaPrimitiveRoot
    ref={ref}
    className={cn("relative overflow-hidden", className)}
    {...props}
  >
    <ScrollAreaPrimitiveViewport className="h-full w-full rounded-[inherit]">
      {children}
    </ScrollAreaPrimitiveViewport>
    <ScrollBar />
    <ScrollAreaPrimitiveCorner />
  </ScrollAreaPrimitiveRoot>
);
ScrollArea.displayName = ScrollAreaPrimitiveRoot.displayName;

export const ScrollBar = ({
  ref,
  className,
  orientation = "vertical",
  ...props
}: ComponentPropsWithoutRef<typeof ScrollAreaPrimitiveScrollAreaScrollbar> &
  RefAttributes<ComponentRef<typeof ScrollAreaPrimitiveScrollAreaScrollbar>>) => (
  <ScrollAreaPrimitiveScrollAreaScrollbar
    ref={ref}
    orientation={orientation}
    className={cn(
      "flex touch-none select-none transition-colors",
      orientation === "vertical" && "h-full w-2.5 border-l border-l-transparent p-[1px]",
      orientation === "horizontal" && "h-2.5 flex-col border-t border-t-transparent p-[1px]",
      className,
    )}
    {...props}
  >
    <ScrollAreaPrimitiveScrollAreaThumb className="relative flex-1 rounded-full bg-border" />
  </ScrollAreaPrimitiveScrollAreaScrollbar>
);
ScrollBar.displayName = ScrollAreaPrimitiveScrollAreaScrollbar.displayName;
