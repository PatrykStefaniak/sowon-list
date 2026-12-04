"use client";

import type { RefAttributes } from "react";

import { type ComponentPropsWithoutRef, type ComponentRef } from "react";
import {
  Root as AvatarPrimitiveRoot,
  Image as AvatarPrimitiveImage,
  Fallback as AvatarPrimitiveFallback,
} from "@radix-ui/react-avatar";

import { cn } from "@/lib/utils";

export const Avatar = ({
  ref,
  className,
  ...props
}: ComponentPropsWithoutRef<typeof AvatarPrimitiveRoot> &
  RefAttributes<ComponentRef<typeof AvatarPrimitiveRoot>>) => (
  <AvatarPrimitiveRoot
    ref={ref}
    className={cn("relative flex h-10 w-10 shrink-0 overflow-hidden rounded-full", className)}
    {...props}
  />
);
Avatar.displayName = AvatarPrimitiveRoot.displayName;

export const AvatarImage = ({
  ref,
  className,
  ...props
}: ComponentPropsWithoutRef<typeof AvatarPrimitiveImage> &
  RefAttributes<ComponentRef<typeof AvatarPrimitiveImage>>) => (
  <AvatarPrimitiveImage
    ref={ref}
    className={cn("aspect-square h-full w-full", className)}
    {...props}
  />
);
AvatarImage.displayName = AvatarPrimitiveImage.displayName;

export const AvatarFallback = ({
  ref,
  className,
  ...props
}: ComponentPropsWithoutRef<typeof AvatarPrimitiveFallback> &
  RefAttributes<ComponentRef<typeof AvatarPrimitiveFallback>>) => (
  <AvatarPrimitiveFallback
    ref={ref}
    className={cn(
      "flex h-full w-full items-center justify-center rounded-full bg-muted",
      className,
    )}
    {...props}
  />
);
AvatarFallback.displayName = AvatarPrimitiveFallback.displayName;
