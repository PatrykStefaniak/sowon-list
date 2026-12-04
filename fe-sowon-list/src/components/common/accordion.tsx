import type { RefAttributes } from "react";
import { type ComponentPropsWithoutRef, type ComponentRef } from "react";
import {
  Root as AccordionPrimitiveRoot,
  Item as AccordionPrimitiveItem,
  Trigger as AccordionPrimitiveTrigger,
  Header as AccordionPrimitiveHeader,
  Content as AccordionPrimitiveContent,
} from "@radix-ui/react-accordion";
import { ChevronDown } from "lucide-react";

import { cn } from "@/lib/utils";

export const Accordion = AccordionPrimitiveRoot;

export const AccordionItem = ({
  ref,
  className,
  ...props
}: ComponentPropsWithoutRef<typeof AccordionPrimitiveItem> &
  RefAttributes<ComponentRef<typeof AccordionPrimitiveItem>>) => (
  <AccordionPrimitiveItem ref={ref} className={cn("border-b", className)} {...props} />
);
AccordionItem.displayName = "AccordionItem";

export const AccordionTrigger = ({
  ref,
  className,
  children,
  ...props
}: ComponentPropsWithoutRef<typeof AccordionPrimitiveTrigger> &
  RefAttributes<ComponentRef<typeof AccordionPrimitiveTrigger>>) => (
  <AccordionPrimitiveHeader className="flex">
    <AccordionPrimitiveTrigger
      ref={ref}
      className={cn(
        "flex flex-1 items-center justify-between py-4 text-sm font-medium cursor-pointer transition-all hover:underline text-left [&[data-state=open]>svg]:rotate-180",
        className,
      )}
      {...props}
    >
      {children}
      <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200" />
    </AccordionPrimitiveTrigger>
  </AccordionPrimitiveHeader>
);
AccordionTrigger.displayName = AccordionPrimitiveTrigger.displayName;

export const AccordionContent = ({
  ref,
  className,
  children,
  ...props
}: ComponentPropsWithoutRef<typeof AccordionPrimitiveContent> &
  RefAttributes<ComponentRef<typeof AccordionPrimitiveContent>>) => (
  <AccordionPrimitiveContent
    ref={ref}
    className="overflow-hidden text-sm data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down"
    {...props}
  >
    <div className={cn("pb-4 pt-0", className)}>{children}</div>
  </AccordionPrimitiveContent>
);
AccordionContent.displayName = AccordionPrimitiveContent.displayName;
