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

// Public
router.get("/", validate({ query: listPackagesQuery }), getPackages);
router.get("/featured", validate({ query: featuredQuery }), getFeatured);

// Manager (static paths before "/:id")
router.get("/mine", ...manager, validate({ query: minePackagesQuery }), getMinePackages);
router.get("/mine/:id", ...manager, validate({ params: idParamsSchema }), getMinePackage);

// Public detail
router.get("/:id", validate({ params: idParamsSchema }), getPackage);

// Manager write operations (ownership is checked inside the service)
router.post("/", ...manager, validate({ body: createPackageSchema }), postPackage);
router.patch(
  "/:id",
  ...manager,
  validate({ params: idParamsSchema, body: updatePackageSchema }),
  patchPackage
);
router.delete("/:id", ...manager, validate({ params: idParamsSchema }), removePackage);

export default router;