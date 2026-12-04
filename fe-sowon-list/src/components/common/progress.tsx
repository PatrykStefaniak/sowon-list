"use client";

import type { RefAttributes } from "react";

import { type ComponentPropsWithoutRef, type ComponentRef } from "react";
import {
  Root as ProgressPrimitiveRoot,
  Indicator as ProgressPrimitiveIndicator,
} from "@radix-ui/react-progress";

import { cn } from "@/lib/utils";

export const Progress = ({
  ref,
  className,
  value,
  ...props
}: ComponentPropsWithoutRef<typeof ProgressPrimitiveRoot> &
  RefAttributes<ComponentRef<typeof ProgressPrimitiveRoot>>) => (
  <ProgressPrimitiveRoot
    ref={ref}
    value={value}
    className={cn("relative h-2 w-full overflow-hidden rounded-full bg-primary/20", className)}
    {...props}
  >
    <ProgressPrimitiveIndicator
      className="h-full w-full flex-1 bg-primary transition-all"
      style={{ transform: `translateX(-${100 - (value || 0)}%)` }}
    />
  </ProgressPrimitiveRoot>
);
Progress.displayName = ProgressPrimitiveRoot.displayName;
