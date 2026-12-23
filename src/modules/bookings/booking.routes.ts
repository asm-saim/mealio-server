import { Router } from "express";
import { requireRole } from "../../middlewares/requireRole.js";
import { validate } from "../../middlewares/validate.js";
import { verifyJWT } from "../../middlewares/verifyJWT.js";
import { idParamsSchema } from "../../utils/schemas.js";

import {
  getEvents,
  getIncoming,
  getMine,
  getOne,
  patchAccept,
  patchCancel,
  patchReject,
  patchStatus,
  postBooking,
} from "./booking.controller.js";

import {
  createBookingSchema,
  eventStatusSchema,
  eventsQuery,
  incomingBookingsQuery,
  listBookingsQuery,
  rejectBookingSchema,
} from "./booking.schema.js";

const router = Router();

const customer = [verifyJWT, requireRole("customer")];
const manager = [verifyJWT, requireRole("manager")];

const id = validate({ params: idParamsSchema });

router.post(
  "/",
  ...customer,
  validate({ body: createBookingSchema }),
  postBooking,
);

router.get(
  "/mine",
  ...customer,
  validate({ query: listBookingsQuery }),
  getMine,
);

router.get(
  "/incoming",
  ...manager,
  validate({ query: incomingBookingsQuery }),
  getIncoming,
);

// Manager event management
router.get("/events", ...manager, validate({ query: eventsQuery }), getEvents);

// Booking details and actions
router.get(
  "/:id",
  verifyJWT,
  requireRole("customer", "manager", "admin"),
  id,
  getOne,
);

router.patch("/:id/cancel", ...customer, id, patchCancel);

router.patch("/:id/accept", ...manager, id, patchAccept);

router.patch(
  "/:id/reject",
  ...manager,
  validate({ params: idParamsSchema, body: rejectBookingSchema }),
  patchReject,
);

router.patch(
  "/:id/status",
  ...manager,
  validate({ params: idParamsSchema, body: eventStatusSchema }),
  patchStatus,
);

export default router;
