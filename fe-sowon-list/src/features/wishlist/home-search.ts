import { getRouteApi } from "@tanstack/react-router";
import { z } from "zod";
import { dealStoreIdsSchema, dealTitleSchema } from "@/lib/deal-search-fields";

const defaultStoreIds = ["1", "7", "25"];

const searchSchema = z.object({
  q: dealTitleSchema.optional().catch(undefined),
  stores: dealStoreIdsSchema
    .transform((ids) => Array.from(new Set(ids)))
    .optional()
    .catch(undefined),
  maxPrice: z.number().min(0).optional().catch(undefined),
  minDiscount: z.number().min(0).max(95).multipleOf(5).optional().catch(undefined),
});

export const validateHomeSearch = (params: Record<string, unknown>) => searchSchema.parse(params);

export const homeRoute = getRouteApi("/");
export const getSearchStoreIds = (ids: string[] | undefined) => ids ?? defaultStoreIds;

export const getSearchIdentity = (title: string | undefined, ids: string[]) =>
  JSON.stringify([title, [...ids].sort()]);
