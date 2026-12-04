import type { RefAttributes } from "react";
import { type ComponentPropsWithoutRef, type ComponentRef, type HTMLAttributes } from "react";
import {
  Root as ContextMenuPrimitiveRoot,
  Trigger as ContextMenuPrimitiveTrigger,
  Group as ContextMenuPrimitiveGroup,
  Portal as ContextMenuPrimitivePortal,
  Sub as ContextMenuPrimitiveSub,
  RadioGroup as ContextMenuPrimitiveRadioGroup,
  SubTrigger as ContextMenuPrimitiveSubTrigger,
  SubContent as ContextMenuPrimitiveSubContent,
  Content as ContextMenuPrimitiveContent,
  Item as ContextMenuPrimitiveItem,
  CheckboxItem as ContextMenuPrimitiveCheckboxItem,
  ItemIndicator as ContextMenuPrimitiveItemIndicator,
  RadioItem as ContextMenuPrimitiveRadioItem,
  Label as ContextMenuPrimitiveLabel,
  Separator as ContextMenuPrimitiveSeparator,
} from "@radix-ui/react-context-menu";
import { Check, ChevronRight, Circle } from "lucide-react";

import { cn } from "@/lib/utils";

export const ContextMenu = ContextMenuPrimitiveRoot;

export const ContextMenuTrigger = ContextMenuPrimitiveTrigger;

export const ContextMenuGroup = ContextMenuPrimitiveGroup;

export const ContextMenuPortal = ContextMenuPrimitivePortal;

export const ContextMenuSub = ContextMenuPrimitiveSub;

export const ContextMenuRadioGroup = ContextMenuPrimitiveRadioGroup;

export const ContextMenuSubTrigger = ({
  ref,
  className,
  inset,
  children,
  ...props
}: ComponentPropsWithoutRef<typeof ContextMenuPrimitiveSubTrigger> & {
  inset?: boolean;
} & RefAttributes<ComponentRef<typeof ContextMenuPrimitiveSubTrigger>>) => (
  <ContextMenuPrimitiveSubTrigger
    ref={ref}
    className={cn(
      "flex cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm focus:outline-hidden focus:bg-accent focus:text-accent-foreground data-[state=open]:bg-accent data-[state=open]:text-accent-foreground",
      inset && "pl-8",
      className,
    )}
    {...props}
  >
    {children}
    <ChevronRight className="ml-auto h-4 w-4" />
  </ContextMenuPrimitiveSubTrigger>
);
ContextMenuSubTrigger.displayName = ContextMenuPrimitiveSubTrigger.displayName;

export const ContextMenuSubContent = ({
  ref,
  className,
  ...props
}: ComponentPropsWithoutRef<typeof ContextMenuPrimitiveSubContent> &
  RefAttributes<ComponentRef<typeof ContextMenuPrimitiveSubContent>>) => (
  <ContextMenuPrimitiveSubContent
    ref={ref}
    className={cn(
      "z-50 min-w-[8rem] overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-lg data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 origin-(--radix-context-menu-content-transform-origin)",
      className,
    )}
    {...props}
  />
);
ContextMenuSubContent.displayName = ContextMenuPrimitiveSubContent.displayName;

export const ContextMenuContent = ({
  ref,
  className,
  ...props
}: ComponentPropsWithoutRef<typeof ContextMenuPrimitiveContent> &
  RefAttributes<ComponentRef<typeof ContextMenuPrimitiveContent>>) => (
  <ContextMenuPrimitivePortal>
    <ContextMenuPrimitiveContent
      ref={ref}
      className={cn(
        "z-50 max-h-(--radix-context-menu-content-available-height) min-w-[8rem] overflow-y-auto overflow-x-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-md data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 origin-(--radix-context-menu-content-transform-origin)",
        className,
      )}
      {...props}
    />
  </ContextMenuPrimitivePortal>
);
ContextMenuContent.displayName = ContextMenuPrimitiveContent.displayName;

export const ContextMenuItem = ({
  ref,
  className,
  inset,
  ...props
}: ComponentPropsWithoutRef<typeof ContextMenuPrimitiveItem> & {
  inset?: boolean;
} & RefAttributes<ComponentRef<typeof ContextMenuPrimitiveItem>>) => (
  <ContextMenuPrimitiveItem
    ref={ref}
    className={cn(
      "relative flex cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm focus:outline-hidden focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
      inset && "pl-8",
      className,
    )}
    {...props}
  />
);
ContextMenuItem.displayName = ContextMenuPrimitiveItem.displayName;

export const ContextMenuCheckboxItem = ({
  ref,
  className,
  children,
  ...props
}: ComponentPropsWithoutRef<typeof ContextMenuPrimitiveCheckboxItem> &
  RefAttributes<ComponentRef<typeof ContextMenuPrimitiveCheckboxItem>>) => (
  <ContextMenuPrimitiveCheckboxItem
    ref={ref}
    className={cn(
      "relative flex cursor-default select-none items-center rounded-sm py-1.5 pl-8 pr-2 text-sm focus:outline-hidden focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
      className,
    )}
    {...props}
  >
    <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
      <ContextMenuPrimitiveItemIndicator>
        <Check className="h-4 w-4" />
      </ContextMenuPrimitiveItemIndicator>
    </span>
    {children}
  </ContextMenuPrimitiveCheckboxItem>
);
ContextMenuCheckboxItem.displayName = ContextMenuPrimitiveCheckboxItem.displayName;

export const ContextMenuRadioItem = ({
  ref,
  className,
  children,
  ...props
}: ComponentPropsWithoutRef<typeof ContextMenuPrimitiveRadioItem> &
  RefAttributes<ComponentRef<typeof ContextMenuPrimitiveRadioItem>>) => (
  <ContextMenuPrimitiveRadioItem
    ref={ref}
    className={cn(
      "relative flex cursor-default select-none items-center rounded-sm py-1.5 pl-8 pr-2 text-sm focus:outline-hidden focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
      className,
    )}
    {...props}
  >
    <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
      <ContextMenuPrimitiveItemIndicator>
        <Circle className="h-4 w-4 fill-current" />
      </ContextMenuPrimitiveItemIndicator>
    </span>
    {children}
  </ContextMenuPrimitiveRadioItem>
);
ContextMenuRadioItem.displayName = ContextMenuPrimitiveRadioItem.displayName;

export const ContextMenuLabel = ({
  ref,
  className,
  inset,
  ...props
}: ComponentPropsWithoutRef<typeof ContextMenuPrimitiveLabel> & {
  inset?: boolean;
} & RefAttributes<ComponentRef<typeof ContextMenuPrimitiveLabel>>) => (
  <ContextMenuPrimitiveLabel
    ref={ref}
    className={cn("px-2 py-1.5 text-sm font-semibold text-foreground", inset && "pl-8", className)}
    {...props}
  />
);
ContextMenuLabel.displayName = ContextMenuPrimitiveLabel.displayName;

export const ContextMenuSeparator = ({
  ref,
  className,
  ...props
}: ComponentPropsWithoutRef<typeof ContextMenuPrimitiveSeparator> &
  RefAttributes<ComponentRef<typeof ContextMenuPrimitiveSeparator>>) => (
  <ContextMenuPrimitiveSeparator
    ref={ref}
    className={cn("-mx-1 my-1 h-px bg-border", className)}
    {...props}
  />
);
ContextMenuSeparator.displayName = ContextMenuPrimitiveSeparator.displayName;

export const ContextMenuShortcut = ({ className, ...props }: HTMLAttributes<HTMLSpanElement>) => {
  return (
    <span
      className={cn("ml-auto text-xs tracking-widest text-muted-foreground", className)}
      {...props}
    />
  );
};
ContextMenuShortcut.displayName = "ContextMenuShortcut";
