import { Router } from "express";
import { z } from "zod";
import { collections } from "../../config/db.js";
import { validate } from "../../middlewares/validate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { getValidated } from "../../utils/validated.js";

const router = Router();

const featuredQuery = z.object({
  limit: z.coerce.number().int().min(1).max(12).default(6),
});

router.get(
  "/featured",
  validate({ query: featuredQuery }),
  asyncHandler(async (_req, res) => {
    const { query } = getValidated<{ query: z.infer<typeof featuredQuery> }>(res);

    const items = await collections
      .reviews()
      .aggregate([
        { $match: { rating: { $gte: 4 } } },
        { $sort: { createdAt: -1 } },
        { $limit: query.limit },
        { $lookup: { from: "packages", localField: "packageId", foreignField: "_id", as: "pkg" } },
        {
          $project: {
            customerName: 1,
            customerImage: 1,
            rating: 1,
            comment: 1,
            createdAt: 1,
            packageName: { $first: "$pkg.name" },
          },
        },
      ])
      .toArray();

    res.json({ success: true, data: items });
  })
);

export default router;