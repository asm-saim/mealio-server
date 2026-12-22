import { Router } from "express";
import { collections } from "../../config/db.js";
import { asyncHandler } from "../../utils/asyncHandler.js";

const router = Router();

// Real counts for the home page stats band
router.get(
  "/",
  asyncHandler(async (_req, res) => {
    const publicMatch = {
      isDeleted: false,
      visibility: "published" as const,
      ownerSuspended: { $ne: true },
    };

    const [partners, packages, categories, dishes] = await Promise.all([
      collections.users().countDocuments({
        role: "manager",
        isActive: { $ne: false },
      }),

      collections.packages().countDocuments(publicMatch),

      collections.categories().countDocuments(),

      collections
        .packages()
        .aggregate<{ total: number }>([
          { $match: publicMatch },
          {
            $group: {
              _id: null,
              total: {
                $sum: {
                  $size: { $ifNull: ["$menuItems", []] },
                },
              },
            },
          },
        ])
        .toArray(),
    ]);

    res.json({
      success: true,
      data: {
        partners,
        packages,
        categories,
        dishes: dishes[0]?.total ?? 0,
      },
    });
  })
);

export default router;
