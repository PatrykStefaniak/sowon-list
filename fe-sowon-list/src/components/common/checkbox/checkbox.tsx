import type { RefAttributes } from "react";
import { type ComponentPropsWithoutRef, type ComponentRef } from "react";
import {
  Root as CheckboxPrimitiveRoot,
  Indicator as CheckboxPrimitiveIndicator,
} from "@radix-ui/react-checkbox";
import { Check } from "lucide-react";

import { cn } from "@/lib/utils";

export const Checkbox = ({
  ref,
  className,
  ...props
}: ComponentPropsWithoutRef<typeof CheckboxPrimitiveRoot> &
  RefAttributes<ComponentRef<typeof CheckboxPrimitiveRoot>>) => (
  <CheckboxPrimitiveRoot
    ref={ref}
    className={cn(
      "grid place-content-center peer h-4 w-4 shrink-0 rounded-sm border border-primary shadow cursor-pointer focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground",
      className,
    )}
    {...props}
  >
    <CheckboxPrimitiveIndicator className={cn("grid place-content-center text-current")}>
      <Check className="h-4 w-4" />
    </CheckboxPrimitiveIndicator>
  </CheckboxPrimitiveRoot>
);
Checkbox.displayName = CheckboxPrimitiveRoot.displayName;
