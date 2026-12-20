import { Router } from "express";
import { z } from "zod";
import { validate } from "../../middlewares/validate.js";
import { verifyJWT } from "../../middlewares/verifyJWT.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { getUser } from "../../utils/ownership.js";
import { idParamsSchema, type IdParams } from "../../utils/schemas.js";
import { getValidated } from "../../utils/validated.js";
import * as service from "./notification.service.js";

const router = Router();
router.use(verifyJWT); // every notification route is private to the signed-in user

const listQuery = z.object({ limit: z.coerce.number().int().min(1).max(50).default(15) });

router.get(
  "/",
  validate({ query: listQuery }),
  asyncHandler(async (req, res) => {
    const { query } = getValidated<{ query: z.infer<typeof listQuery> }>(res);
    res.json({ success: true, data: await service.listNotifications(getUser(req).id, query.limit) });
  })
);

router.patch(
  "/read-all",
  asyncHandler(async (req, res) => {
    await service.markAllRead(getUser(req).id);
    res.json({ success: true, message: "All notifications marked as read" });
  })
);

router.patch(
  "/:id/read",
  validate({ params: idParamsSchema }),
  asyncHandler(async (req, res) => {
    const { params } = getValidated<{ params: IdParams }>(res);
    await service.markRead(getUser(req).id, params.id);
    res.json({ success: true, message: "Notification marked as read" });
  })
);

export default router;