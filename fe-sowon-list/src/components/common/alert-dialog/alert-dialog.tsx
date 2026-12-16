import type { RefAttributes } from "react";
import { type ComponentPropsWithoutRef, type ComponentRef, type HTMLAttributes } from "react";
import {
  Root as AlertDialogPrimitiveRoot,
  Trigger as AlertDialogPrimitiveTrigger,
  Portal as AlertDialogPrimitivePortal,
  Overlay as AlertDialogPrimitiveOverlay,
  Content as AlertDialogPrimitiveContent,
  Title as AlertDialogPrimitiveTitle,
  Description as AlertDialogPrimitiveDescription,
  Action as AlertDialogPrimitiveAction,
  Cancel as AlertDialogPrimitiveCancel,
} from "@radix-ui/react-alert-dialog";

import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/common/button/button-variants";

export const AlertDialog = AlertDialogPrimitiveRoot;

export const AlertDialogTrigger = AlertDialogPrimitiveTrigger;

export const AlertDialogPortal = AlertDialogPrimitivePortal;

export const AlertDialogOverlay = ({
  ref,
  className,
  ...props
}: ComponentPropsWithoutRef<typeof AlertDialogPrimitiveOverlay> &
  RefAttributes<ComponentRef<typeof AlertDialogPrimitiveOverlay>>) => (
  <AlertDialogPrimitiveOverlay
    className={cn(
      "fixed inset-0 z-50 bg-black/80 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
      className,
    )}
    {...props}
    ref={ref}
  />
);
AlertDialogOverlay.displayName = AlertDialogPrimitiveOverlay.displayName;

export const AlertDialogContent = ({
  ref,
  className,
  ...props
}: ComponentPropsWithoutRef<typeof AlertDialogPrimitiveContent> &
  RefAttributes<ComponentRef<typeof AlertDialogPrimitiveContent>>) => (
  <AlertDialogPortal>
    <AlertDialogOverlay />
    <AlertDialogPrimitiveContent
      ref={ref}
      className={cn(
        "fixed left-[50%] top-[50%] z-50 grid w-full max-w-lg translate-x-[-50%] translate-y-[-50%] gap-4 border bg-background p-6 shadow-lg duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 sm:rounded-lg",
        className,
      )}
      {...props}
    />
  </AlertDialogPortal>
);
AlertDialogContent.displayName = AlertDialogPrimitiveContent.displayName;

export const AlertDialogHeader = ({ className, ...props }: HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex flex-col space-y-2 text-center sm:text-left", className)} {...props} />
);
AlertDialogHeader.displayName = "AlertDialogHeader";

export const AlertDialogFooter = ({ className, ...props }: HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn("flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2", className)}
    {...props}
  />
);
AlertDialogFooter.displayName = "AlertDialogFooter";

export const AlertDialogTitle = ({
  ref,
  className,
  ...props
}: ComponentPropsWithoutRef<typeof AlertDialogPrimitiveTitle> &
  RefAttributes<ComponentRef<typeof AlertDialogPrimitiveTitle>>) => (
  <AlertDialogPrimitiveTitle
    ref={ref}
    className={cn("text-lg font-semibold", className)}
    {...props}
  />
);
AlertDialogTitle.displayName = AlertDialogPrimitiveTitle.displayName;

export const AlertDialogDescription = ({
  ref,
  className,
  ...props
}: ComponentPropsWithoutRef<typeof AlertDialogPrimitiveDescription> &
  RefAttributes<ComponentRef<typeof AlertDialogPrimitiveDescription>>) => (
  <AlertDialogPrimitiveDescription
    ref={ref}
    className={cn("text-sm text-muted-foreground", className)}
    {...props}
  />
);
AlertDialogDescription.displayName = AlertDialogPrimitiveDescription.displayName;

export const AlertDialogAction = ({
  ref,
  className,
  ...props
}: ComponentPropsWithoutRef<typeof AlertDialogPrimitiveAction> &
  RefAttributes<ComponentRef<typeof AlertDialogPrimitiveAction>>) => (
  <AlertDialogPrimitiveAction ref={ref} className={cn(buttonVariants(), className)} {...props} />
);
AlertDialogAction.displayName = AlertDialogPrimitiveAction.displayName;

export const AlertDialogCancel = ({
  ref,
  className,
  ...props
}: ComponentPropsWithoutRef<typeof AlertDialogPrimitiveCancel> &
  RefAttributes<ComponentRef<typeof AlertDialogPrimitiveCancel>>) => (
  <AlertDialogPrimitiveCancel
    ref={ref}
    className={cn(buttonVariants({ variant: "outline" }), "mt-2 sm:mt-0", className)}
    {...props}
  />
);
AlertDialogCancel.displayName = AlertDialogPrimitiveCancel.displayName;
