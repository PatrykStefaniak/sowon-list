"use client";

import type { RefAttributes } from "react";

import { createContext, type ComponentPropsWithoutRef, type ComponentRef, useContext } from "react";
import {
  Root as ToggleGroupPrimitiveRoot,
  Item as ToggleGroupPrimitiveItem,
} from "@radix-ui/react-toggle-group";
import { type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";
import { toggleVariants } from "@/components/common/toggle";

const ToggleGroupContext = createContext<VariantProps<typeof toggleVariants>>({
  size: "default",
  variant: "default",
});

export const ToggleGroup = ({
  ref,
  className,
  variant,
  size,
  children,
  ...props
}: ComponentPropsWithoutRef<typeof ToggleGroupPrimitiveRoot> &
  VariantProps<typeof toggleVariants> &
  RefAttributes<ComponentRef<typeof ToggleGroupPrimitiveRoot>>) => (
  <ToggleGroupPrimitiveRoot
    ref={ref}
    className={cn("flex items-center justify-center gap-1", className)}
    {...props}
  >
    <ToggleGroupContext.Provider value={{ variant, size }}>{children}</ToggleGroupContext.Provider>
  </ToggleGroupPrimitiveRoot>
);

ToggleGroup.displayName = ToggleGroupPrimitiveRoot.displayName;

export const ToggleGroupItem = ({
  ref,
  className,
  children,
  variant,
  size,
  ...props
}: ComponentPropsWithoutRef<typeof ToggleGroupPrimitiveItem> &
  VariantProps<typeof toggleVariants> &
  RefAttributes<ComponentRef<typeof ToggleGroupPrimitiveItem>>) => {
  const context = useContext(ToggleGroupContext);

  return (
    <ToggleGroupPrimitiveItem
      ref={ref}
      className={cn(
        toggleVariants({
          variant: context.variant || variant,
          size: context.size || size,
        }),
        className,
      )}
      {...props}
    >
      {children}
    </ToggleGroupPrimitiveItem>
  );
};

ToggleGroupItem.displayName = ToggleGroupPrimitiveItem.displayName;
