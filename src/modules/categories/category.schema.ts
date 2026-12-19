import { z } from "zod";
import { httpsUrl } from "../../utils/schemas.js";

const categoryBody = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(50),
  description: z.string().trim().min(10, "Description must be at least 10 characters").max(300),
  image: httpsUrl,
});

export const createCategorySchema = categoryBody;

export const updateCategorySchema = categoryBody
  .partial()
  .refine((o) => Object.keys(o).length > 0, "Provide at least one field to update");

export type CategoryInput = z.infer<typeof createCategorySchema>;
export type CategoryUpdateInput = z.infer<typeof updateCategorySchema>;