import type { RefAttributes } from "react";
import {
  type ComponentProps,
  type ComponentPropsWithoutRef,
  type ComponentRef,
  type HTMLAttributes,
} from "react";
import {
  Menu as MenubarPrimitiveMenu,
  Group as MenubarPrimitiveGroup,
  Portal as MenubarPrimitivePortal,
  RadioGroup as MenubarPrimitiveRadioGroup,
  Sub as MenubarPrimitiveSub,
  Root as MenubarPrimitiveRoot,
  Trigger as MenubarPrimitiveTrigger,
  SubTrigger as MenubarPrimitiveSubTrigger,
  SubContent as MenubarPrimitiveSubContent,
  Content as MenubarPrimitiveContent,
  Item as MenubarPrimitiveItem,
  CheckboxItem as MenubarPrimitiveCheckboxItem,
  ItemIndicator as MenubarPrimitiveItemIndicator,
  RadioItem as MenubarPrimitiveRadioItem,
  Label as MenubarPrimitiveLabel,
  Separator as MenubarPrimitiveSeparator,
} from "@radix-ui/react-menubar";
import { Check, ChevronRight, Circle } from "lucide-react";

import { cn } from "@/lib/utils";

export const MenubarMenu = ({ ...props }: ComponentProps<typeof MenubarPrimitiveMenu>) => {
  return <MenubarPrimitiveMenu {...props} />;
};

export const MenubarGroup = ({ ...props }: ComponentProps<typeof MenubarPrimitiveGroup>) => {
  return <MenubarPrimitiveGroup {...props} />;
};

export const MenubarPortal = ({ ...props }: ComponentProps<typeof MenubarPrimitivePortal>) => {
  return <MenubarPrimitivePortal {...props} />;
};

export const MenubarRadioGroup = ({
  ...props
}: ComponentProps<typeof MenubarPrimitiveRadioGroup>) => {
  return <MenubarPrimitiveRadioGroup {...props} />;
};

export const MenubarSub = ({ ...props }: ComponentProps<typeof MenubarPrimitiveSub>) => {
  return <MenubarPrimitiveSub data-slot="menubar-sub" {...props} />;
};

export const Menubar = ({
  ref,
  className,
  ...props
}: ComponentPropsWithoutRef<typeof MenubarPrimitiveRoot> &
  RefAttributes<ComponentRef<typeof MenubarPrimitiveRoot>>) => (
  <MenubarPrimitiveRoot
    ref={ref}
    className={cn(
      "flex h-9 items-center space-x-1 rounded-md border bg-background p-1 shadow-sm",
      className,
    )}
    {...props}
  />
);
Menubar.displayName = MenubarPrimitiveRoot.displayName;

export const MenubarTrigger = ({
  ref,
  className,
  ...props
}: ComponentPropsWithoutRef<typeof MenubarPrimitiveTrigger> &
  RefAttributes<ComponentRef<typeof MenubarPrimitiveTrigger>>) => (
  <MenubarPrimitiveTrigger
    ref={ref}
    className={cn(
      "flex cursor-default select-none items-center rounded-sm px-3 py-1 text-sm font-medium focus:outline-hidden focus:bg-accent focus:text-accent-foreground data-[state=open]:bg-accent data-[state=open]:text-accent-foreground",
      className,
    )}
    {...props}
  />
);
MenubarTrigger.displayName = MenubarPrimitiveTrigger.displayName;

export const MenubarSubTrigger = ({
  ref,
  className,
  inset,
  children,
  ...props
}: ComponentPropsWithoutRef<typeof MenubarPrimitiveSubTrigger> & {
  inset?: boolean;
} & RefAttributes<ComponentRef<typeof MenubarPrimitiveSubTrigger>>) => (
  <MenubarPrimitiveSubTrigger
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
  </MenubarPrimitiveSubTrigger>
);
MenubarSubTrigger.displayName = MenubarPrimitiveSubTrigger.displayName;

export const MenubarSubContent = ({
  ref,
  className,
  ...props
}: ComponentPropsWithoutRef<typeof MenubarPrimitiveSubContent> &
  RefAttributes<ComponentRef<typeof MenubarPrimitiveSubContent>>) => (
  <MenubarPrimitiveSubContent
    ref={ref}
    className={cn(
      "z-50 min-w-[8rem] overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-lg data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 origin-(--radix-menubar-content-transform-origin)",
      className,
    )}
    {...props}
  />
);
MenubarSubContent.displayName = MenubarPrimitiveSubContent.displayName;

export const MenubarContent = ({
  ref,
  className,
  align = "start",
  alignOffset = -4,
  sideOffset = 8,
  ...props
}: ComponentPropsWithoutRef<typeof MenubarPrimitiveContent> &
  RefAttributes<ComponentRef<typeof MenubarPrimitiveContent>>) => (
  <MenubarPrimitivePortal>
    <MenubarPrimitiveContent
      ref={ref}
      align={align}
      alignOffset={alignOffset}
      sideOffset={sideOffset}
      className={cn(
        "z-50 min-w-[12rem] overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-md data-[state=open]:animate-in data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 origin-(--radix-menubar-content-transform-origin)",
        className,
      )}
      {...props}
    />
  </MenubarPrimitivePortal>
);
MenubarContent.displayName = MenubarPrimitiveContent.displayName;

export const MenubarItem = ({
  ref,
  className,
  inset,
  ...props
}: ComponentPropsWithoutRef<typeof MenubarPrimitiveItem> & {
  inset?: boolean;
} & RefAttributes<ComponentRef<typeof MenubarPrimitiveItem>>) => (
  <MenubarPrimitiveItem
    ref={ref}
    className={cn(
      "relative flex cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm focus:outline-hidden focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
      inset && "pl-8",
      className,
    )}
    {...props}
  />
);
MenubarItem.displayName = MenubarPrimitiveItem.displayName;

export const MenubarCheckboxItem = ({
  ref,
  className,
  children,
  ...props
}: ComponentPropsWithoutRef<typeof MenubarPrimitiveCheckboxItem> &
  RefAttributes<ComponentRef<typeof MenubarPrimitiveCheckboxItem>>) => (
  <MenubarPrimitiveCheckboxItem
    ref={ref}
    className={cn(
      "relative flex cursor-default select-none items-center rounded-sm py-1.5 pl-8 pr-2 text-sm focus:outline-hidden focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
      className,
    )}
    {...props}
  >
    <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
      <MenubarPrimitiveItemIndicator>
        <Check className="h-4 w-4" />
      </MenubarPrimitiveItemIndicator>
    </span>
    {children}
  </MenubarPrimitiveCheckboxItem>
);
MenubarCheckboxItem.displayName = MenubarPrimitiveCheckboxItem.displayName;

export const MenubarRadioItem = ({
  ref,
  className,
  children,
  ...props
}: ComponentPropsWithoutRef<typeof MenubarPrimitiveRadioItem> &
  RefAttributes<ComponentRef<typeof MenubarPrimitiveRadioItem>>) => (
  <MenubarPrimitiveRadioItem
    ref={ref}
    className={cn(
      "relative flex cursor-default select-none items-center rounded-sm py-1.5 pl-8 pr-2 text-sm focus:outline-hidden focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
      className,
    )}
    {...props}
  >
    <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
      <MenubarPrimitiveItemIndicator>
        <Circle className="h-4 w-4 fill-current" />
      </MenubarPrimitiveItemIndicator>
    </span>
    {children}
  </MenubarPrimitiveRadioItem>
);
MenubarRadioItem.displayName = MenubarPrimitiveRadioItem.displayName;

export const MenubarLabel = ({
  ref,
  className,
  inset,
  ...props
}: ComponentPropsWithoutRef<typeof MenubarPrimitiveLabel> & {
  inset?: boolean;
} & RefAttributes<ComponentRef<typeof MenubarPrimitiveLabel>>) => (
  <MenubarPrimitiveLabel
    ref={ref}
    className={cn("px-2 py-1.5 text-sm font-semibold", inset && "pl-8", className)}
    {...props}
  />
);
MenubarLabel.displayName = MenubarPrimitiveLabel.displayName;

export const MenubarSeparator = ({
  ref,
  className,
  ...props
}: ComponentPropsWithoutRef<typeof MenubarPrimitiveSeparator> &
  RefAttributes<ComponentRef<typeof MenubarPrimitiveSeparator>>) => (
  <MenubarPrimitiveSeparator
    ref={ref}
    className={cn("-mx-1 my-1 h-px bg-muted", className)}
    {...props}
  />
);
MenubarSeparator.displayName = MenubarPrimitiveSeparator.displayName;

export const MenubarShortcut = ({ className, ...props }: HTMLAttributes<HTMLSpanElement>) => {
  return (
    <span
      className={cn("ml-auto text-xs tracking-widest text-muted-foreground", className)}
      {...props}
    />
  );
};
MenubarShortcut.displayname = "MenubarShortcut";
