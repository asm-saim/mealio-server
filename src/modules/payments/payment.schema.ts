import { z } from "zod";
import { objectIdSchema } from "../../utils/objectId.js";
import { paginationQuery } from "../../utils/pagination.js";

export const checkoutParamsSchema = z.object({ bookingId: objectIdSchema });

export const verifyBodySchema = z.object({
  sessionId: z.string().trim().min(10).max(255).startsWith("cs_", "Invalid payment session"),
});

export const paymentsQuery = paginationQuery.extend({
  status: z.enum(["all", "paid", "pending", "failed", "refunded"]).default("all"),
});

export type PaymentsQuery = z.infer<typeof paymentsQuery>;