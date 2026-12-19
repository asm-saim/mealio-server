import { z } from "zod";
import { objectIdSchema } from "../../utils/objectId.js";
import { paginationQuery } from "../../utils/pagination.js";
import { httpsUrl } from "../../utils/schemas.js";

export const FOOD_CATEGORIES = ["appetizer", "main_course", "dessert", "beverage", "side"] as const;

// "" from an empty form field becomes undefined
const optionalImage = z
  .union([httpsUrl, z.literal("")])
  .optional()
  .transform((v) => (v ? v : undefined));

export const menuItemSchema = z.object({
  _id: objectIdSchema.optional(), // send it back to keep an existing item's id
  name: z.string().trim().min(2, "Item name must be at least 2 characters").max(80),
  description: z.string().trim().min(3, "Item description is required").max(200),
  category: z.enum(FOOD_CATEGORIES),
  image: optionalImage,
});

// No .default() here on purpose: partial() for updates must not reset omitted fields
const packageBody = z.object({
  name: z.string().trim().min(3, "Name must be at least 3 characters").max(100),
  description: z.string().trim().min(20, "Description must be at least 20 characters").max(2000),
  categoryId: objectIdSchema,
  image: httpsUrl,
  gallery: z.array(httpsUrl).max(6, "Up to 6 gallery images").optional(),
  pricePerPerson: z.coerce
    .number("Price must be a number")
    .int("Price must be a whole number")
    .min(1, "Price must be at least 1")
    .max(100000),
  minGuests: z.coerce
    .number("Minimum guests must be a number")
    .int("Minimum guests must be a whole number")
    .min(1, "Minimum guests must be at least 1")
    .max(5000),
  menuItems: z
    .array(menuItemSchema)
    .min(1, "Add at least one menu item")
    .max(40, "Up to 40 menu items"),
  additionalInfo: z.string().trim().max(1000).optional(),
  visibility: z.enum(["published", "hidden"]).optional(),
});

export const createPackageSchema = packageBody;

export const updatePackageSchema = packageBody
  .partial()
  .refine((o) => Object.keys(o).length > 0, "Provide at least one field to update");

const optionalText = z.string().trim().max(100).optional();
const optionalNumber = z.preprocess(
  (v) => (v === "" || v === undefined ? undefined : v),
  z.coerce.number().min(0, "Must be 0 or more").optional()
);

// Public list: search + category + price range + sort + pagination
export const listPackagesQuery = paginationQuery
  .extend({
    search: optionalText,
    category: optionalText, // category id or slug
    minPrice: optionalNumber,
    maxPrice: optionalNumber,
    sort: z.enum(["newest", "price_asc", "price_desc"]).default("newest"),
  })
  .refine(
    (q) => q.minPrice === undefined || q.maxPrice === undefined || q.minPrice <= q.maxPrice,
    { path: ["minPrice"], message: "Min price cannot be greater than max price" }
  );

export const featuredQuery = z.object({
  limit: z.coerce.number().int().min(1).max(12).default(6),
});

export const minePackagesQuery = paginationQuery.extend({
  search: optionalText,
  status: z.enum(["all", "published", "hidden"]).default("all"),
});

export type MenuItemInput = z.infer<typeof menuItemSchema>;
export type CreatePackageInput = z.infer<typeof createPackageSchema>;
export type UpdatePackageInput = z.infer<typeof updatePackageSchema>;
export type ListPackagesQuery = z.infer<typeof listPackagesQuery>;
export type FeaturedQuery = z.infer<typeof featuredQuery>;
export type MinePackagesQuery = z.infer<typeof minePackagesQuery>;
