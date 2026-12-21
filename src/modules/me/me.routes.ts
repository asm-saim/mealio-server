import { Router } from "express";
import { z } from "zod";
import { collections } from "../../config/db.js";
import { requireRole } from "../../middlewares/requireRole.js";
import { validate } from "../../middlewares/validate.js";
import { verifyJWT } from "../../middlewares/verifyJWT.js";
import { ApiError } from "../../utils/apiError.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { getUser } from "../../utils/ownership.js";
import { httpsUrl } from "../../utils/schemas.js";
import { findUserById, userIdFilter } from "../../utils/userLookup.js";

const router = Router();
router.use(verifyJWT); // everything under /api/me is private

const BD_PHONE = /^(\+?88)?01[3-9]\d{8}$/;

const businessSchema = z.object({
  businessName: z.string().trim().min(2, "Business name must be at least 2 characters").max(80),
  businessDescription: z
    .string()
    .trim()
    .min(10, "Description must be at least 10 characters")
    .max(500, "Description must be 500 characters or fewer"),
  businessPhone: z.string().trim().regex(BD_PHONE, "Enter a valid Bangladeshi mobile number"),
  businessAddress: z.string().trim().min(5, "Enter the full business address").max(200),
  businessImage: z.union([httpsUrl, z.literal("")]).optional(),
});

router.get("/", (req, res) => {
  res.json({ success: true, data: getUser(req) });
});

router.get(
  "/profile",
  asyncHandler(async (req, res) => {
    const user = getUser(req);
    const doc = await findUserById(user.id);
    if (!doc) throw ApiError.notFound("Account not found");

    res.json({
      success: true,
      data: {
        id: user.id,
        name: doc.name,
        email: doc.email,
        image: doc.image ?? null,
        phone: doc.phone ?? "",
        role: user.role,
        createdAt: doc.createdAt ?? null,
        business:
          user.role === "manager"
            ? {
                businessName: doc.businessName ?? "",
                businessDescription: doc.businessDescription ?? "",
                businessPhone: doc.businessPhone ?? "",
                businessAddress: doc.businessAddress ?? "",
                businessImage: doc.businessImage ?? null,
              }
            : null,
      },
    });
  })
);

// Managers only. Name, phone and photo are updated through Better Auth on the client.
router.patch(
  "/business",
  requireRole("manager"),
  validate({ body: businessSchema }),
  asyncHandler(async (req, res) => {
    const user = getUser(req);
    const { businessImage, ...rest } = req.body as z.infer<typeof businessSchema>;

    const set: Record<string, unknown> = { ...rest, updatedAt: new Date() };
    if (businessImage) set.businessImage = businessImage; // empty keeps the current image

    await collections.users().updateOne(userIdFilter(user.id), { $set: set });
    res.json({ success: true, message: "Business information updated" });
  })
);

export default router;