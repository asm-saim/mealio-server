import { Router } from "express";
import { z } from "zod";
import { requireRole } from "../../middlewares/requireRole.js";
import { validate } from "../../middlewares/validate.js";
import { verifyJWT } from "../../middlewares/verifyJWT.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { getUser } from "../../utils/ownership.js";
import { getValidated } from "../../utils/validated.js";
import * as service from "./analytics.service.js";

const router = Router();

const monthsQuery = z.object({ months: z.coerce.number().int().min(3).max(12).default(6) });
type MonthsQuery = z.infer<typeof monthsQuery>;
const months = (res: Parameters<typeof getValidated>[0]) => getValidated<{ query: MonthsQuery }>(res).query.months;

// Each dashboard only ever sees its own role's numbers. The user id comes from the verified token.
router.get(
  "/customer",
  verifyJWT,
  requireRole("customer"),
  validate({ query: monthsQuery }),
  asyncHandler(async (req, res) => {
    res.json({ success: true, data: await service.customerAnalytics(getUser(req).id, months(res)) });
  })
);

router.get(
  "/manager",
  verifyJWT,
  requireRole("manager"),
  validate({ query: monthsQuery }),
  asyncHandler(async (req, res) => {
    res.json({ success: true, data: await service.managerAnalytics(getUser(req).id, months(res)) });
  })
);

router.get(
  "/admin",
  verifyJWT,
  requireRole("admin"),
  validate({ query: monthsQuery }),
  asyncHandler(async (_req, res) => {
    res.json({ success: true, data: await service.adminAnalytics(months(res)) });
  })
);

export default router;