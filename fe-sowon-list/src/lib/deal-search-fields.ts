import { z } from "zod";

export const dealTitleSchema = z.string().trim().min(1).max(100);
