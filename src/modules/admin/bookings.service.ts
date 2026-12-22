import type { Filter, ObjectId } from "mongodb";
import { collections } from "../../config/db.js";
import type { AuthUser } from "../../types/auth.js";
import type { Booking } from "../../types/models.js";
import { ApiError } from "../../utils/apiError.js";
import { formatDateLabel, isoToDate } from "../../utils/dates.js";
import { escapeRegex } from "../../utils/escapeRegex.js";
import { buildMeta, getSkip } from "../../utils/pagination.js";
import { notify } from "../notifications/notification.service.js";
import type { AdminBookingsQuery } from "./admin.schema.js";
import {
  ACTIVE_BOOKING_STATUSES,
  MANAGER_LOOKUP,
  MANAGER_NAME,
  OPEN_PAYMENT_STATUSES,
} from "./constants.js";

function buildMatch(q: AdminBookingsQuery): Filter<Booking> {
  const match: Filter<Booking> = {};

  if (q.status !== "all") match.status = q.status;
  if (q.manager) match.managerId = q.manager;
  if (q.search) match.customerName = { $regex: escapeRegex(q.search), $options: "i" };
  if (q.flagged === "yes") match.flagged = true;

  if (q.payment === "awaiting") {
    // "Awaiting payment" only means something for completed bookings
    if (q.status !== "all" && q.status !== "completed") return { _id: { $in: [] } };
    match.status = "completed";
    match.paymentStatus = { $in: [...OPEN_PAYMENT_STATUSES] };
  } else if (q.payment !== "all") {
    match.paymentStatus = q.payment;
  }

  if (q.eventFrom || q.eventTo) {
    match.eventDate = {
      ...(q.eventFrom && { $gte: isoToDate(q.eventFrom) }),
      ...(q.eventTo && { $lte: isoToDate(q.eventTo) }),
    };
  }
  return match;
}

export async function listAdminBookings(q: AdminBookingsQuery) {
  const match = buildMatch(q);

  const [items, total] = await Promise.all([
    collections
      .bookings()
      .aggregate([
        { $match: match },
        { $sort: { createdAt: -1, _id: -1 } },
        { $skip: getSkip(q.page, q.limit) },
        { $limit: q.limit },
        MANAGER_LOOKUP,
        {
          $project: {
            packageId: 1,
            packageName: "$packageSnapshot.name",
            packageImage: "$packageSnapshot.image",
            customerName: 1,
            contactPhone: 1,
            eventType: 1,
            eventDate: 1,
            location: 1,
            guestCount: 1,
            totalAmount: 1,
            status: 1,
            paymentStatus: 1,
            createdAt: 1,
            flagged: 1,
            adminNote: 1,
            managerName: MANAGER_NAME,
          },
        },
      ])
      .toArray(),
    collections.bookings().countDocuments(match),
  ]);

  return { items, meta: buildMeta(total, q.page, q.limit) };
}

export async function flagBooking(id: ObjectId, body: { flagged: boolean; note?: string }) {
  const now = new Date();
  const result = await collections.bookings().updateOne(
    { _id: id },
    {
      $set: {
        flagged: body.flagged,
        updatedAt: now,
        ...(body.flagged ? { flaggedAt: now } : {}),
        ...(body.note !== undefined ? { adminNote: body.note } : {}),
      },
      ...(body.flagged ? {} : { $unset: { flaggedAt: "" } }),
    }
  );
  if (!result.matchedCount) throw ApiError.notFound("Booking not found");
  return { _id: id, flagged: body.flagged };
}

export async function cancelBooking(id: ObjectId, admin: AuthUser, reason: string) {
  const now = new Date();
  // Atomic: only a booking that is still active can be cancelled, and only once
  const updated = await collections.bookings().findOneAndUpdate(
    { _id: id, status: { $in: [...ACTIVE_BOOKING_STATUSES] } },
    {
      $set: { status: "cancelled", cancelReason: reason, updatedAt: now },
      $push: { statusHistory: { status: "cancelled", at: now, by: admin.id } },
    },
    { returnDocument: "after" }
  );

  if (!updated) {
    const exists = await collections.bookings().countDocuments({ _id: id }, { limit: 1 });
    if (!exists) throw ApiError.notFound("Booking not found");
    throw ApiError.conflict("Only bookings that are still active can be cancelled.");
  }

  const message = `Booking for "${updated.packageSnapshot.name}" on ${formatDateLabel(updated.eventDate)} was cancelled by an administrator. Reason: ${reason}`;
  await Promise.all([
    notify(updated.customerId, {
      title: "Booking cancelled by an administrator",
      message,
      link: `/dashboard/customer/bookings/${id}`,
    }),
    notify(updated.managerId, {
      title: "Booking cancelled by an administrator",
      message,
      link: `/dashboard/manager/bookings/${id}`,
    }),
  ]);

  return { _id: id, status: updated.status };
}