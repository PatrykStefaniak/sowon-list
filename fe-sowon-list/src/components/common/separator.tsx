import type { RefAttributes } from "react";
import { type ComponentPropsWithoutRef, type ComponentRef } from "react";
import { Root as SeparatorPrimitiveRoot } from "@radix-ui/react-separator";

import { cn } from "@/lib/utils";

export const Separator = ({
  ref,
  className,
  orientation = "horizontal",
  decorative = true,
  ...props
}: ComponentPropsWithoutRef<typeof SeparatorPrimitiveRoot> &
  RefAttributes<ComponentRef<typeof SeparatorPrimitiveRoot>>) => (
  <SeparatorPrimitiveRoot
    ref={ref}
    decorative={decorative}
    orientation={orientation}
    className={cn(
      "shrink-0 bg-border",
      orientation === "horizontal" ? "h-[1px] w-full" : "h-full w-[1px]",
      className,
    )}
    {...props}
  />
);
Separator.displayName = SeparatorPrimitiveRoot.displayName;
