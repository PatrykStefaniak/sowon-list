"use client";

import type { RefAttributes } from "react";

import { type ComponentPropsWithoutRef, type ComponentRef } from "react";
import {
  Provider as TooltipPrimitiveProvider,
  Root as TooltipPrimitiveRoot,
  Trigger as TooltipPrimitiveTrigger,
  Content as TooltipPrimitiveContent,
  Portal as TooltipPrimitivePortal,
} from "@radix-ui/react-tooltip";

import { cn } from "@/lib/utils";

export const TooltipProvider = TooltipPrimitiveProvider;

export const Tooltip = TooltipPrimitiveRoot;

export const TooltipTrigger = TooltipPrimitiveTrigger;

export const TooltipContent = ({
  ref,
  className,
  sideOffset = 4,
  ...props
}: ComponentPropsWithoutRef<typeof TooltipPrimitiveContent> &
  RefAttributes<ComponentRef<typeof TooltipPrimitiveContent>>) => (
  <TooltipPrimitivePortal>
    <TooltipPrimitiveContent
      ref={ref}
      sideOffset={sideOffset}
      className={cn(
        "z-50 overflow-hidden rounded-md bg-primary px-3 py-1.5 text-xs text-primary-foreground animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 origin-(--radix-tooltip-content-transform-origin)",
        className,
      )}
      {...props}
    />
  </TooltipPrimitivePortal>
);
TooltipContent.displayName = TooltipPrimitiveContent.displayName;
