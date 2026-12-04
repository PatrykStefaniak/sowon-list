import type { RefAttributes } from "react";
import { type ComponentPropsWithoutRef, type ComponentRef } from "react";
import {
  Root as TabsPrimitiveRoot,
  List as TabsPrimitiveList,
  Trigger as TabsPrimitiveTrigger,
  Content as TabsPrimitiveContent,
} from "@radix-ui/react-tabs";

import { cn } from "@/lib/utils";

export const Tabs = TabsPrimitiveRoot;

export const TabsList = ({
  ref,
  className,
  ...props
}: ComponentPropsWithoutRef<typeof TabsPrimitiveList> &
  RefAttributes<ComponentRef<typeof TabsPrimitiveList>>) => (
  <TabsPrimitiveList
    ref={ref}
    className={cn(
      "inline-flex h-9 items-center justify-center rounded-lg bg-muted p-1 text-muted-foreground",
      className,
    )}
    {...props}
  />
);
TabsList.displayName = TabsPrimitiveList.displayName;

export const TabsTrigger = ({
  ref,
  className,
  ...props
}: ComponentPropsWithoutRef<typeof TabsPrimitiveTrigger> &
  RefAttributes<ComponentRef<typeof TabsPrimitiveTrigger>>) => (
  <TabsPrimitiveTrigger
    ref={ref}
    className={cn(
      "inline-flex items-center justify-center whitespace-nowrap rounded-md px-3 py-1 text-sm font-medium ring-offset-background cursor-pointer transition-all focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 disabled:cursor-not-allowed data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow",
      className,
    )}
    {...props}
  />
);
TabsTrigger.displayName = TabsPrimitiveTrigger.displayName;

export const TabsContent = ({
  ref,
  className,
  ...props
}: ComponentPropsWithoutRef<typeof TabsPrimitiveContent> &
  RefAttributes<ComponentRef<typeof TabsPrimitiveContent>>) => (
  <TabsPrimitiveContent
    ref={ref}
    className={cn(
      "mt-2 ring-offset-background focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
      className,
    )}
    {...props}
  />
);
TabsContent.displayName = TabsPrimitiveContent.displayName;
