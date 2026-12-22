import { z } from "zod";
import { isValidIsoDate } from "../../utils/dates.js";
import { objectIdSchema } from "../../utils/objectId.js";
import { paginationQuery } from "../../utils/pagination.js";

const text = z.string().trim().max(100).optional();
const userId = z.string().trim().min(1).max(64);
const isoDate = z.string().refine(isValidIsoDate, "Enter a valid date");

export const userIdParams = z.object({ id: userId });

export const usersQuery = paginationQuery.extend({
  role: z.enum(["all", "customer", "manager", "admin"]).default("all"),
  status: z.enum(["all", "active", "inactive"]).default("all"),
  search: text,
});

export const lookupQuery = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
});

export const roleBody = z.object({
  role: z.enum(["customer", "manager", "admin"]),
  businessName: z.string().trim().min(2, "Business name must be at least 2 characters").max(80).optional(),
});

export const statusBody = z.object({ isActive: z.boolean("isActive must be true or false") });

export const adminPackagesQuery = paginationQuery.extend({
  search: text,
  category: objectIdSchema.optional(),
  manager: userId.optional(),
  visibility: z.enum(["all", "published", "hidden"]).default("all"),
});

export const moderateBody = z
  .object({
    visibility: z.enum(["published", "hidden"]).optional(),
    isFeatured: z.boolean().optional(),
  })
  .refine((o) => Object.keys(o).length > 0, "Provide at least one field to update");

export const adminBookingsQuery = paginationQuery
  .extend({
    search: text,
    manager: userId.optional(),
    status: z
      .enum(["all", "pending", "confirmed", "preparation", "in_progress", "completed", "rejected", "cancelled"])
      .default("all"),
    payment: z.enum(["all", "unpaid", "pending", "paid", "failed", "refunded", "awaiting"]).default("all"),
    eventFrom: isoDate.optional(),
    eventTo: isoDate.optional(),
    flagged: z.enum(["all", "yes"]).default("all"),
  })
  .refine((q) => !q.eventFrom || !q.eventTo || q.eventFrom <= q.eventTo, {
    path: ["eventFrom"],
    message: "The 'from' date can't be after the 'to' date",
  });

export const flagBody = z.object({
  flagged: z.boolean("flagged must be true or false"),
  note: z.string().trim().max(500, "Keep the note under 500 characters").optional(),
});

export const cancelBody = z.object({
  reason: z
    .string()
    .trim()
    .min(5, "Please give a short reason (at least 5 characters)")
    .max(300, "Keep the reason under 300 characters"),
});

export const adminTransactionsQuery = paginationQuery.extend({
  status: z.enum(["all", "paid", "pending", "failed", "refunded"]).default("all"),
  search: text,
  manager: userId.optional(),
});

export type UsersQuery = z.infer<typeof usersQuery>;
export type AdminPackagesQuery = z.infer<typeof adminPackagesQuery>;
export type AdminBookingsQuery = z.infer<typeof adminBookingsQuery>;
export type AdminTransactionsQuery = z.infer<typeof adminTransactionsQuery>;