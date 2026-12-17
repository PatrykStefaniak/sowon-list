import { getRouteApi } from "@tanstack/react-router";
import { z } from "zod";
import { dealTitleSchema } from "@/lib/deal-search-fields";
import { regionSchema } from "@/lib/store-catalog";

export const storeSelectionSchema = z
  .array(z.string().min(1))
  .max(50)
  .transform((ids) => [...new Set(ids)].sort());

const searchSchema = z.object({
  region: z.string().toUpperCase().pipe(regionSchema).optional().catch(undefined),
  q: dealTitleSchema.optional().catch(undefined),
  stores: storeSelectionSchema.optional().catch(undefined),
  maxPrice: z.number().min(0).optional().catch(undefined),
  minDiscount: z.number().min(0).max(95).multipleOf(5).optional().catch(undefined),
});

export const validateHomeSearch = (params: Record<string, unknown>) => searchSchema.parse(params);

export const homeRoute = getRouteApi("/");

export const getSearchIdentity = (title: string | undefined, stores: string[], region = "US") =>
  JSON.stringify([title, stores, region]);
