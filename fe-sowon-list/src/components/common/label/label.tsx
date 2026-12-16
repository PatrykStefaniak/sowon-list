"use client";

import type { RefAttributes } from "react";

import { type ComponentPropsWithoutRef, type ComponentRef } from "react";
import { Root as LabelPrimitiveRoot } from "@radix-ui/react-label";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const labelVariants = cva(
  "text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70",
);

export const Label = ({
  ref,
  className,
  ...props
}: ComponentPropsWithoutRef<typeof LabelPrimitiveRoot> &
  VariantProps<typeof labelVariants> &
  RefAttributes<ComponentRef<typeof LabelPrimitiveRoot>>) => (
  <LabelPrimitiveRoot ref={ref} className={cn(labelVariants(), className)} {...props} />
);
Label.displayName = LabelPrimitiveRoot.displayName;
