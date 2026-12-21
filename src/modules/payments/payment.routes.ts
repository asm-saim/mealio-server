import { Router } from "express";
import { requireRole } from "../../middlewares/requireRole.js";
import { validate } from "../../middlewares/validate.js";
import { verifyJWT } from "../../middlewares/verifyJWT.js";
import { paginationQuery } from "../../utils/pagination.js";
import { idParamsSchema } from "../../utils/schemas.js";
import {
  getAwaiting,
  getManager,
  getMine,
  getOne,
  getSummary,
  postCheckout,
  postVerify,
} from "./payment.controller.js";
import { checkoutParamsSchema, paymentsQuery, verifyBodySchema } from "./payment.schema.js";

const router = Router();
const customer = [verifyJWT, requireRole("customer")];
const manager = [verifyJWT, requireRole("manager")];

router.post("/checkout/:bookingId", ...customer, validate({ params: checkoutParamsSchema }), postCheckout);
router.post("/verify", ...customer, validate({ body: verifyBodySchema }), postVerify);
router.get("/mine", ...customer, validate({ query: paymentsQuery }), getMine);

router.get("/manager/summary", ...manager, getSummary);
router.get("/manager/awaiting", ...manager, validate({ query: paginationQuery }), getAwaiting);
router.get("/manager", ...manager, validate({ query: paymentsQuery }), getManager);

router.get(
  "/:id",
  verifyJWT,
  requireRole("customer", "manager", "admin"),
  validate({ params: idParamsSchema }),
  getOne
);

export default router;