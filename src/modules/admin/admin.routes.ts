import { Router } from "express";
import { requireRole } from "../../middlewares/requireRole.js";
import { validate } from "../../middlewares/validate.js";
import { verifyJWT } from "../../middlewares/verifyJWT.js";
import type { Role } from "../../types/models.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { toObjectId } from "../../utils/objectId.js";
import { getUser } from "../../utils/ownership.js";
import { type IdParams, idParamsSchema } from "../../utils/schemas.js";
import { getValidated } from "../../utils/validated.js";
import {
  type AdminBookingsQuery,
  type AdminPackagesQuery,
  type AdminTransactionsQuery,
  type UsersQuery,
  adminBookingsQuery,
  adminPackagesQuery,
  adminTransactionsQuery,
  cancelBody,
  flagBody,
  lookupQuery,
  moderateBody,
  roleBody,
  statusBody,
  userIdParams,
  usersQuery,
} from "./admin.schema.js";
import * as bookings from "./bookings.service.js";
import * as packages from "./packages.service.js";
import * as transactions from "./transactions.service.js";
import * as users from "./users.service.js";

const router = Router();

// Every route below is admin-only
router.use(verifyJWT, requireRole("admin"));

// Builds a GET handler for paginated lists
const list = <Q>(fn: (query: Q) => Promise<{ items: unknown[]; meta: unknown }>) =>
  asyncHandler(async (_req, res) => {
    const { query } = getValidated<{ query: Q }>(res);
    const { items, meta } = await fn(query);
    res.json({ success: true, data: items, meta });
  });

/* ---- users ---- */
router.get("/users", validate({ query: usersQuery }), list<UsersQuery>(users.listUsers));

router.get(
  "/users/lookup",
  validate({ query: lookupQuery }),
  asyncHandler(async (_req, res) => {
    const { query } = getValidated<{ query: { email: string } }>(res);
    res.json({ success: true, data: await users.lookupUser(query.email) });
  })
);

router.get(
  "/users/:id",
  validate({ params: userIdParams }),
  asyncHandler(async (_req, res) => {
    const { params } = getValidated<{ params: { id: string } }>(res);
    res.json({ success: true, data: await users.getUserDetail(params.id) });
  })
);

router.patch(
  "/users/:id/role",
  validate({ params: userIdParams, body: roleBody }),
  asyncHandler(async (req, res) => {
    const { params, body } = getValidated<{
      params: { id: string };
      body: { role: Role; businessName?: string };
    }>(res);
    const data = await users.changeRole(getUser(req), params.id, body.role, body.businessName);
    res.json({ success: true, message: "Role updated", data });
  })
);

router.patch(
  "/users/:id/status",
  validate({ params: userIdParams, body: statusBody }),
  asyncHandler(async (req, res) => {
    const { params, body } = getValidated<{ params: { id: string }; body: { isActive: boolean } }>(res);
    const data = await users.setUserActive(getUser(req), params.id, body.isActive);
    res.json({ success: true, message: body.isActive ? "Account activated" : "Account deactivated", data });
  })
);

router.get(
  "/managers/options",
  asyncHandler(async (_req, res) => {
    res.json({ success: true, data: await users.managerOptions() });
  })
);

/* ---- packages ---- */
router.get(
  "/packages",
  validate({ query: adminPackagesQuery }),
  list<AdminPackagesQuery>(packages.listAdminPackages)
);

router.patch(
  "/packages/:id",
  validate({ params: idParamsSchema, body: moderateBody }),
  asyncHandler(async (_req, res) => {
    const { params, body } = getValidated<{
      params: IdParams;
      body: { visibility?: "published" | "hidden"; isFeatured?: boolean };
    }>(res);
    res.json({ success: true, data: await packages.moderatePackage(toObjectId(params.id), body) });
  })
);

/* ---- bookings ---- */
router.get(
  "/bookings",
  validate({ query: adminBookingsQuery }),
  list<AdminBookingsQuery>(bookings.listAdminBookings)
);

router.patch(
  "/bookings/:id/flag",
  validate({ params: idParamsSchema, body: flagBody }),
  asyncHandler(async (_req, res) => {
    const { params, body } = getValidated<{ params: IdParams; body: { flagged: boolean; note?: string } }>(res);
    const data = await bookings.flagBooking(toObjectId(params.id), body);
    res.json({ success: true, message: body.flagged ? "Booking flagged" : "Flag removed", data });
  })
);

router.patch(
  "/bookings/:id/cancel",
  validate({ params: idParamsSchema, body: cancelBody }),
  asyncHandler(async (req, res) => {
    const { params, body } = getValidated<{ params: IdParams; body: { reason: string } }>(res);
    const data = await bookings.cancelBooking(toObjectId(params.id), getUser(req), body.reason);
    res.json({ success: true, message: "Booking cancelled", data });
  })
);

/* ---- transactions ---- */
router.get(
  "/transactions/summary",
  asyncHandler(async (_req, res) => {
    res.json({ success: true, data: await transactions.transactionsSummary() });
  })
);

router.get(
  "/transactions",
  validate({ query: adminTransactionsQuery }),
  list<AdminTransactionsQuery>(transactions.listAdminTransactions)
);

export default router;