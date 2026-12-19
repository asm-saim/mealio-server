import { z } from "zod";
import { objectIdSchema } from "./objectId.js";

export const httpsUrl = z
  .string()
  .trim()
  .url("Enter a valid URL")
  .refine((u) => u.startsWith("https://"), "URL must start with https://");

export const idParamsSchema = z.object({ id: objectIdSchema });
export type IdParams = z.infer<typeof idParamsSchema>;