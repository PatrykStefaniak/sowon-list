import type { RefAttributes } from "react";
import { type ComponentPropsWithoutRef, type ComponentRef } from "react";
import {
  Root as RadioGroupPrimitiveRoot,
  Item as RadioGroupPrimitiveItem,
  Indicator as RadioGroupPrimitiveIndicator,
} from "@radix-ui/react-radio-group";
import { Circle } from "lucide-react";

import { cn } from "@/lib/utils";

export const RadioGroup = ({
  ref,
  className,
  ...props
}: ComponentPropsWithoutRef<typeof RadioGroupPrimitiveRoot> &
  RefAttributes<ComponentRef<typeof RadioGroupPrimitiveRoot>>) => {
  return <RadioGroupPrimitiveRoot className={cn("grid gap-2", className)} {...props} ref={ref} />;
};
RadioGroup.displayName = RadioGroupPrimitiveRoot.displayName;

export const RadioGroupItem = ({
  ref,
  className,
  ...props
}: ComponentPropsWithoutRef<typeof RadioGroupPrimitiveItem> &
  RefAttributes<ComponentRef<typeof RadioGroupPrimitiveItem>>) => {
  return (
    <RadioGroupPrimitiveItem
      ref={ref}
      className={cn(
        "aspect-square h-4 w-4 rounded-full border border-primary text-primary shadow cursor-pointer focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <RadioGroupPrimitiveIndicator className="flex items-center justify-center">
        <Circle className="h-3.5 w-3.5 fill-primary" />
      </RadioGroupPrimitiveIndicator>
    </RadioGroupPrimitiveItem>
  );
};
RadioGroupItem.displayName = RadioGroupPrimitiveItem.displayName;
