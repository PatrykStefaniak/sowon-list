"use client";

import type { RefAttributes } from "react";

import { type ComponentPropsWithoutRef, type ComponentRef } from "react";
import {
  Root as SelectPrimitiveRoot,
  Group as SelectPrimitiveGroup,
  Value as SelectPrimitiveValue,
  Trigger as SelectPrimitiveTrigger,
  Icon as SelectPrimitiveIcon,
  ScrollUpButton as SelectPrimitiveScrollUpButton,
  ScrollDownButton as SelectPrimitiveScrollDownButton,
  Content as SelectPrimitiveContent,
  Portal as SelectPrimitivePortal,
  Viewport as SelectPrimitiveViewport,
  Label as SelectPrimitiveLabel,
  Item as SelectPrimitiveItem,
  ItemIndicator as SelectPrimitiveItemIndicator,
  ItemText as SelectPrimitiveItemText,
  Separator as SelectPrimitiveSeparator,
} from "@radix-ui/react-select";
import { Check, ChevronDown, ChevronUp } from "lucide-react";

import { cn } from "@/lib/utils";

export const Select = SelectPrimitiveRoot;

export const SelectGroup = SelectPrimitiveGroup;

export const SelectValue = SelectPrimitiveValue;

export const SelectTrigger = ({
  ref,
  className,
  children,
  ...props
}: ComponentPropsWithoutRef<typeof SelectPrimitiveTrigger> &
  RefAttributes<ComponentRef<typeof SelectPrimitiveTrigger>>) => (
  <SelectPrimitiveTrigger
    ref={ref}
    className={cn(
      "flex h-9 w-full items-center justify-between whitespace-nowrap rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm ring-offset-background cursor-pointer data-[placeholder]:text-muted-foreground focus:outline-hidden focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50 [&>span]:line-clamp-1",
      className,
    )}
    {...props}
  >
    {children}
    <SelectPrimitiveIcon asChild>
      <ChevronDown className="h-4 w-4 opacity-50" />
    </SelectPrimitiveIcon>
  </SelectPrimitiveTrigger>
);
SelectTrigger.displayName = SelectPrimitiveTrigger.displayName;

export const SelectScrollUpButton = ({
  ref,
  className,
  ...props
}: ComponentPropsWithoutRef<typeof SelectPrimitiveScrollUpButton> &
  RefAttributes<ComponentRef<typeof SelectPrimitiveScrollUpButton>>) => (
  <SelectPrimitiveScrollUpButton
    ref={ref}
    className={cn("flex cursor-default items-center justify-center py-1", className)}
    {...props}
  >
    <ChevronUp className="h-4 w-4" />
  </SelectPrimitiveScrollUpButton>
);
SelectScrollUpButton.displayName = SelectPrimitiveScrollUpButton.displayName;

export const SelectScrollDownButton = ({
  ref,
  className,
  ...props
}: ComponentPropsWithoutRef<typeof SelectPrimitiveScrollDownButton> &
  RefAttributes<ComponentRef<typeof SelectPrimitiveScrollDownButton>>) => (
  <SelectPrimitiveScrollDownButton
    ref={ref}
    className={cn("flex cursor-default items-center justify-center py-1", className)}
    {...props}
  >
    <ChevronDown className="h-4 w-4" />
  </SelectPrimitiveScrollDownButton>
);
SelectScrollDownButton.displayName = SelectPrimitiveScrollDownButton.displayName;

export const SelectContent = ({
  ref,
  className,
  children,
  position = "popper",
  ...props
}: ComponentPropsWithoutRef<typeof SelectPrimitiveContent> &
  RefAttributes<ComponentRef<typeof SelectPrimitiveContent>>) => (
  <SelectPrimitivePortal>
    <SelectPrimitiveContent
      ref={ref}
      className={cn(
        "relative z-50 max-h-(--radix-select-content-available-height) min-w-[8rem] overflow-y-auto overflow-x-hidden rounded-md border bg-popover text-popover-foreground shadow-md data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 origin-(--radix-select-content-transform-origin)",
        position === "popper" &&
          "data-[side=bottom]:translate-y-1 data-[side=left]:-translate-x-1 data-[side=right]:translate-x-1 data-[side=top]:-translate-y-1",
        className,
      )}
      position={position}
      {...props}
    >
      <SelectScrollUpButton />
      <SelectPrimitiveViewport
        className={cn(
          "p-1",
          position === "popper" &&
            "h-[var(--radix-select-trigger-height)] w-full min-w-[var(--radix-select-trigger-width)]",
        )}
      >
        {children}
      </SelectPrimitiveViewport>
      <SelectScrollDownButton />
    </SelectPrimitiveContent>
  </SelectPrimitivePortal>
);
SelectContent.displayName = SelectPrimitiveContent.displayName;

export const SelectLabel = ({
  ref,
  className,
  ...props
}: ComponentPropsWithoutRef<typeof SelectPrimitiveLabel> &
  RefAttributes<ComponentRef<typeof SelectPrimitiveLabel>>) => (
  <SelectPrimitiveLabel
    ref={ref}
    className={cn("px-2 py-1.5 text-sm font-semibold", className)}
    {...props}
  />
);
SelectLabel.displayName = SelectPrimitiveLabel.displayName;

export const SelectItem = ({
  ref,
  className,
  children,
  ...props
}: ComponentPropsWithoutRef<typeof SelectPrimitiveItem> &
  RefAttributes<ComponentRef<typeof SelectPrimitiveItem>>) => (
  <SelectPrimitiveItem
    ref={ref}
    className={cn(
      "relative flex w-full cursor-default select-none items-center rounded-sm py-1.5 pl-2 pr-8 text-sm focus:outline-hidden focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
      className,
    )}
    {...props}
  >
    <span className="absolute right-2 flex h-3.5 w-3.5 items-center justify-center">
      <SelectPrimitiveItemIndicator>
        <Check className="h-4 w-4" />
      </SelectPrimitiveItemIndicator>
    </span>
    <SelectPrimitiveItemText>{children}</SelectPrimitiveItemText>
  </SelectPrimitiveItem>
);
SelectItem.displayName = SelectPrimitiveItem.displayName;

export const SelectSeparator = ({
  ref,
  className,
  ...props
}: ComponentPropsWithoutRef<typeof SelectPrimitiveSeparator> &
  RefAttributes<ComponentRef<typeof SelectPrimitiveSeparator>>) => (
  <SelectPrimitiveSeparator
    ref={ref}
    className={cn("-mx-1 my-1 h-px bg-muted", className)}
    {...props}
  />
);
SelectSeparator.displayName = SelectPrimitiveSeparator.displayName;
