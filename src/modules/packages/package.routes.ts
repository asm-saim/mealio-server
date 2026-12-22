import { Router } from "express";
import { requireRole } from "../../middlewares/requireRole.js";
import { validate } from "../../middlewares/validate.js";
import { verifyJWT } from "../../middlewares/verifyJWT.js";
import { idParamsSchema } from "../../utils/schemas.js";
import {
  getFeatured,
  getMinePackage,
  getMinePackages,
  getPackage,
  getPackages,
  patchPackage,
  postPackage,
  removePackage,
} from "./package.controller.js";
import {
  createPackageSchema,
  featuredQuery,
  listPackagesQuery,
  minePackagesQuery,
  updatePackageSchema,
} from "./package.schema.js";

const router = Router();

const manager = [verifyJWT, requireRole("manager")];
const managerOrAdmin = [verifyJWT, requireRole("manager", "admin")];

/* ---------------------------- public ---------------------------- */

router.get("/", validate({ query: listPackagesQuery }), getPackages);
router.get("/featured", validate({ query: featuredQuery }), getFeatured);

/* ---------------------------- manager ---------------------------- */

router.get(
  "/mine",
  ...manager,
  validate({ query: minePackagesQuery }),
  getMinePackages
);

/* ------------------------ manager or admin ------------------------ */

router.get(
  "/mine/:id",
  ...managerOrAdmin,
  validate({ params: idParamsSchema }),
  getMinePackage
);

router.patch(
  "/:id",
  ...managerOrAdmin,
  validate({ params: idParamsSchema, body: updatePackageSchema }),
  patchPackage
);

router.delete(
  "/:id",
  ...managerOrAdmin,
  validate({ params: idParamsSchema }),
  removePackage
);

/* ---------------------------- public detail ---------------------------- */

router.get(
  "/:id",
  validate({ params: idParamsSchema }),
  getPackage
);

/* ---------------------------- manager write ---------------------------- */

router.post(
  "/",
  ...manager,
  validate({ body: createPackageSchema }),
  postPackage
);

export default router;
