import { z } from "zod";

export const dealTitleSchema = z.string().trim().min(1).max(100);
export const cheapSharkStoreIdsSchema = z.array(z.string().regex(/^\d+$/)).max(50);
