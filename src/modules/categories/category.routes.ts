import { Router } from "express";
import { requireRole } from "../../middlewares/requireRole.js";
import { validate } from "../../middlewares/validate.js";
import { verifyJWT } from "../../middlewares/verifyJWT.js";
import { idParamsSchema } from "../../utils/schemas.js";
import {
  getCategories,
  patchCategory,
  postCategory,
  removeCategory,
} from "./category.controller.js";
import { createCategorySchema, updateCategorySchema } from "./category.schema.js";

const router = Router();

router.get("/", getCategories);

router.post("/", verifyJWT, requireRole("admin"), validate({ body: createCategorySchema }), postCategory);
router.patch(
  "/:id",
  verifyJWT,
  requireRole("admin"),
  validate({ params: idParamsSchema, body: updateCategorySchema }),
  patchCategory
);
router.delete(
  "/:id",
  verifyJWT,
  requireRole("admin"),
  validate({ params: idParamsSchema }),
  removeCategory
);

export default router;