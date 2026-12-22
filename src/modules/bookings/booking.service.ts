
import type { Document, Filter, ObjectId } from "mongodb";
import { collections } from "../../config/db.js";
import { MAX_PAYABLE_BDT } from "../../config/payment.js";
import type { AuthUser } from "../../types/auth.js";
import type { Booking, BookingStatus } from "../../types/models.js";
import { ApiError } from "../../utils/apiError.js";
import {
  dateToIso,
  formatDateLabel,
  isoToDate,
  todayInDhaka,
} from "../../utils/dates.js";
import { omitUndefined } from "../../utils/omitUndefined.js";
import { buildMeta, getSkip } from "../../utils/pagination.js";
import { toObjectId } from "../../utils/objectId.js";
import { findUserById } from "../../utils/userLookup.js";
import { notify } from "../notifications/notification.service.js";
import { reconcileBookingPayment } from "../payments/payment.service.js";
import type {
  CreateBookingInput,
  EventsQuery,
  EventStatusInput,
  ListBookingsQuery,
} from "./booking.schema.js";

// Statuses where the manager is "booked" for that date
const HOLDING_STATUSES: BookingStatus[] = [
  "confirmed",
  "preparation",
  "in_progress",
];

const ref = (id: ObjectId) => id.toHexString().slice(-6).toUpperCase();

const LIST_PROJECTION = {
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
};

/* ---------------------------- customer ---------------------------- */

export async function createBooking(
  user: AuthUser,
  input: CreateBookingInput,
) {
  const pkg = await collections.packages().findOne({
    _id: toObjectId(input.packageId),
    isDeleted: false,
    visibility: "published",
    ownerSuspended: { $ne: true },
  });

  if (!pkg?._id) {
    throw ApiError.notFound("This package is no longer available");
  }

  if (input.guestCount < pkg.minGuests) {
    throw ApiError.badRequest("Validation failed", [
      {
        field: "guestCount",
        message: `This package needs at least ${pkg.minGuests} guests`,
      },
    ]);
  }

  const manager = await findUserById(pkg.managerId, { isActive: 1 });

  if (!manager || manager.isActive === false) {
    throw ApiError.conflict(
      "This caterer is not accepting bookings right now",
    );
  }

  const eventDate = isoToDate(input.eventDate);

  const duplicate = await collections.bookings().countDocuments(
    {
      customerId: user.id,
      packageId: pkg._id,
      eventDate,
      status: { $in: ["pending", ...HOLDING_STATUSES] },
    },
    { limit: 1 },
  );

  if (duplicate) {
    throw ApiError.conflict(
      "You already have an active booking for this package on that date",
    );
  }

  const category = await collections
    .categories()
    .findOne({ _id: pkg.categoryId }, { projection: { name: 1 } });

  // Always calculate the total using the database package price
  const totalAmount = pkg.pricePerPerson * input.guestCount;

  // Prevent bookings exceeding the online payment limit
  if (totalAmount > MAX_PAYABLE_BDT) {
    const maxGuests = Math.floor(
      MAX_PAYABLE_BDT / pkg.pricePerPerson,
    );

    throw ApiError.badRequest("Validation failed", [
      {
        field: "guestCount",
        message: `For online payment, this package allows up to ${maxGuests.toLocaleString("en-US")} guests per booking. Please contact us for larger events.`,
      },
    ]);
  }

  const now = new Date();

  const doc: Booking = omitUndefined({
    packageId: pkg._id,
    packageSnapshot: {
      name: pkg.name,
      image: pkg.image,
      category: category?.name ?? "Catering",
      pricePerPerson: pkg.pricePerPerson,
      minGuests: pkg.minGuests,
      menuItems: pkg.menuItems,
    },
    customerId: user.id,
    customerName: user.name,
    customerEmail: user.email,
    contactPhone: input.contactPhone,
    managerId: pkg.managerId,
    eventType: input.eventType,
    eventDate,
    location: input.location,
    guestCount: input.guestCount,
    specialRequirements: input.specialRequirements || undefined,
    totalAmount,
    status: "pending" as const,
    paymentStatus: "unpaid" as const,
    statusHistory: [{ status: "pending" as const, at: now, by: user.id }],
    createdAt: now,
    updatedAt: now,
  });

  const { insertedId } = await collections.bookings().insertOne(doc);

  await notify(pkg.managerId, {
    title: "New booking request",
    message: `${user.name} requested "${pkg.name}" for ${input.guestCount} guests on ${formatDateLabel(eventDate)}.`,
    link: `/dashboard/manager/bookings/${insertedId}`,
  });

  return { _id: insertedId, totalAmount, status: doc.status };
}

async function listFor(
  field: "customerId" | "managerId",
  userId: string,
  query: ListBookingsQuery,
) {
  const match = { [field]: userId } as Filter<Booking>;

  if (query.status !== "all") {
    match.status = query.status;
  }

  const [items, total] = await Promise.all([
    collections
      .bookings()
      .aggregate([
        { $match: match },
        { $sort: { createdAt: -1, _id: -1 } },
        { $skip: getSkip(query.page, query.limit) },
        { $limit: query.limit },
        { $project: LIST_PROJECTION },
      ])
      .toArray(),

    collections.bookings().countDocuments(match),
  ]);

  return {
    items,
    meta: buildMeta(total, query.page, query.limit),
  };
}

export const listCustomerBookings = (
  user: AuthUser,
  query: ListBookingsQuery,
) => listFor("customerId", user.id, query);

export async function cancelBooking(id: ObjectId, user: AuthUser) {
  const now = new Date();

  const updated = await collections.bookings().findOneAndUpdate(
    { _id: id, customerId: user.id, status: "pending" },
    {
      $set: { status: "cancelled", updatedAt: now },
      $push: {
        statusHistory: {
          status: "cancelled",
          at: now,
          by: user.id,
        },
      },
    },
    { returnDocument: "after" },
  );

  if (!updated) {
    const exists = await collections
      .bookings()
      .countDocuments({ _id: id, customerId: user.id }, { limit: 1 });

    if (!exists) {
      throw ApiError.notFound("Booking not found");
    }

    throw ApiError.conflict(
      "Only pending booking requests can be cancelled",
    );
  }

  await notify(updated.managerId, {
    title: "Booking request cancelled",
    message: `${updated.customerName} cancelled the request for "${updated.packageSnapshot.name}" on ${formatDateLabel(updated.eventDate)}.`,
    link: `/dashboard/manager/bookings/${id}`,
  });

  return { _id: updated._id, status: updated.status };
}

/* ---------------------------- shared read ---------------------------- */

export async function getBooking(id: ObjectId, user: AuthUser) {
  const found = await collections.bookings().findOne({ _id: id });

  const allowed =
    found &&
    (user.role === "admin" ||
      (user.role === "manager" && found.managerId === user.id) ||
      (user.role === "customer" && found.customerId === user.id));

  // 404 (not 403) so booking ids can't be probed
  if (!found || !allowed) {
    throw ApiError.notFound("Booking not found");
  }

  let booking = found;

  // A payment may have finished while the customer was away.
  // Check with Stripe and synchronize the booking.
  if (booking.paymentStatus === "pending") {
    try {
      await reconcileBookingPayment(id);

      booking =
        (await collections.bookings().findOne({ _id: id })) ?? booking;
    } catch (error) {
      console.warn(
        "Could not sync payment for booking",
        String(id),
        error,
      );
    }
  }

  const [manager, transaction] = await Promise.all([
    findUserById(booking.managerId, {
      name: 1,
      businessName: 1,
      businessPhone: 1,
      businessAddress: 1,
    }),

    collections.transactions().findOne(
      { bookingId: id },
      { sort: { createdAt: -1 } },
    ),
  ]);

  const {
    managerId: _managerId,
    customerId: _customerId,
    statusHistory,
    flagged,
    flaggedAt,
    adminNote,
    ...rest
  } = booking;

  return {
    ...rest,

    // Flags and private notes are for admins only
    ...(user.role === "admin"
      ? { flagged: Boolean(flagged), flaggedAt, adminNote }
      : {}),

    statusHistory: statusHistory.map(({ status, at }) => ({
      status,
      at,
    })),

    manager: manager
      ? {
          businessName: manager.businessName ?? manager.name,
          phone: manager.businessPhone ?? null,
          address: manager.businessAddress ?? null,
        }
      : null,

    payment: transaction
      ? {
          transactionId: transaction.transactionId,
          status: transaction.status,
          method: transaction.method,
          methodDetail: transaction.methodDetail,
          amount: transaction.amount,
          paidAt: transaction.paidAt,
          receiptUrl: transaction.receiptUrl,
        }
      : null,
  };
}

/* ---------------------------- manager ---------------------------- */

export const listManagerBookings = (
  user: AuthUser,
  query: ListBookingsQuery,
) => listFor("managerId", user.id, query);

async function loadPendingForManager(id: ObjectId, user: AuthUser) {
  const booking = await collections
    .bookings()
    .findOne({ _id: id, managerId: user.id });

  if (!booking) {
    throw ApiError.notFound("Booking not found");
  }

  if (booking.status !== "pending") {
    throw ApiError.conflict(
      `This request has already been ${booking.status}`,
    );
  }

  return booking;
}

export async function acceptBooking(id: ObjectId, user: AuthUser) {
  const booking = await loadPendingForManager(id, user);

  if (dateToIso(booking.eventDate) < todayInDhaka()) {
    throw ApiError.conflict(
      "This event date has already passed, so it can't be accepted. You can reject the request instead.",
    );
  }

  const clash = await collections.bookings().countDocuments(
    {
      managerId: user.id,
      eventDate: booking.eventDate,
      status: { $in: HOLDING_STATUSES },
      _id: { $ne: id },
    },
    { limit: 1 },
  );

  if (clash) {
    throw ApiError.conflict(
      `You already have a confirmed event on ${formatDateLabel(booking.eventDate)}. Reject this request or finish that event first.`,
    );
  }

  const now = new Date();

  // Prevent double acceptance from two tabs or simultaneous requests
  const updated = await collections.bookings().findOneAndUpdate(
    { _id: id, managerId: user.id, status: "pending" },
    {
      $set: { status: "confirmed", updatedAt: now },
      $push: {
        statusHistory: {
          status: "confirmed",
          at: now,
          by: user.id,
        },
      },
    },
    { returnDocument: "after" },
  );

  if (!updated) {
    throw ApiError.conflict(
      "This request was just updated. Refresh to see the latest status.",
    );
  }

  await notify(updated.customerId, {
    title: "Booking accepted",
    message: `Your booking #${ref(id)} for "${updated.packageSnapshot.name}" on ${formatDateLabel(updated.eventDate)} is confirmed. No payment is needed yet.`,
    link: `/dashboard/customer/bookings/${id}`,
  });

  return { _id: updated._id, status: updated.status };
}

export async function rejectBooking(
  id: ObjectId,
  user: AuthUser,
  reason?: string,
) {
  await loadPendingForManager(id, user);

  const now = new Date();
  const cleanReason = reason?.trim() || undefined;

  const updated = await collections.bookings().findOneAndUpdate(
    { _id: id, managerId: user.id, status: "pending" },
    {
      $set: {
        status: "rejected",
        updatedAt: now,
        ...(cleanReason ? { rejectionReason: cleanReason } : {}),
      },
      $push: {
        statusHistory: {
          status: "rejected",
          at: now,
          by: user.id,
        },
      },
    },
    { returnDocument: "after" },
  );

  if (!updated) {
    throw ApiError.conflict(
      "This request was just updated. Refresh to see the latest status.",
    );
  }

  await notify(updated.customerId, {
    title: "Booking declined",
    message: `Your request #${ref(id)} for "${updated.packageSnapshot.name}" was declined.${cleanReason ? ` Reason: ${cleanReason}` : ""}`,
    link: `/dashboard/customer/bookings/${id}`,
  });

  return { _id: updated._id, status: updated.status };
}

/* ---------------------------- events (manager) ---------------------------- */

const EVENT_VIEWS: Record<EventsQuery["view"], BookingStatus[]> = {
  all: ["confirmed", "preparation", "in_progress", "completed"],
  upcoming: ["confirmed", "preparation"],
  ongoing: ["in_progress"],
  completed: ["completed"],
};

export async function listManagerEvents(
  user: AuthUser,
  query: EventsQuery,
) {
  const match: Filter<Booking> = {
    managerId: user.id,
    status: { $in: EVENT_VIEWS[query.view] },
  };

  // Nearest events first for upcoming and ongoing,
  // most recent first otherwise.
  const sort: Document =
    query.view === "upcoming" || query.view === "ongoing"
      ? { eventDate: 1, _id: 1 }
      : { eventDate: -1, _id: -1 };

  const [items, total] = await Promise.all([
    collections
      .bookings()
      .aggregate([
        { $match: match },
        { $sort: sort },
        { $skip: getSkip(query.page, query.limit) },
        { $limit: query.limit },
        { $project: LIST_PROJECTION },
      ])
      .toArray(),

    collections.bookings().countDocuments(match),
  ]);

  return {
    items,
    meta: buildMeta(total, query.page, query.limit),
  };
}

// Forward-only, one step at a time
const NEXT_STATUS: Partial<
  Record<BookingStatus, EventStatusInput["status"]>
> = {
  confirmed: "preparation",
  preparation: "in_progress",
  in_progress: "completed",
};

const STEP_NOTICES: Record<
  EventStatusInput["status"],
  (b: Booking) => { title: string; message: string }
> = {
  preparation: (b) => ({
    title: "Preparation started",
    message: `The caterer has started preparing for your event "${b.packageSnapshot.name}" on ${formatDateLabel(b.eventDate)}.`,
  }),

  in_progress: (b) => ({
    title: "Catering in progress",
    message: `Your catering service for "${b.packageSnapshot.name}" is now in progress.`,
  }),

  completed: (b) => ({
    title: "Event completed",
    message: `Your event "${b.packageSnapshot.name}" is completed. You can now pay the full amount of ${b.totalAmount.toLocaleString("en-US")} BDT.`,
  }),
};

export async function updateEventStatus(
  id: ObjectId,
  user: AuthUser,
  target: EventStatusInput["status"],
) {
  const booking = await collections.bookings().findOne({
    _id: id,
    managerId: user.id,
  });

  if (!booking) {
    throw ApiError.notFound("Booking not found");
  }

  const expected = NEXT_STATUS[booking.status];

  if (!expected) {
    throw ApiError.conflict(
      booking.status === "pending"
        ? "Accept this request first, then you can update the event progress."
        : booking.status === "completed"
          ? "This event is already completed."
          : `This booking is ${booking.status}, so its progress can't be updated.`,
    );
  }

  if (expected !== target) {
    throw ApiError.conflict(
      `The next step for this event is "${expected.replace("_", " ")}". Steps can't be skipped or reversed.`,
    );
  }

  const now = new Date();

  // Prevent double updates from two tabs or simultaneous requests
  const updated = await collections.bookings().findOneAndUpdate(
    { _id: id, managerId: user.id, status: booking.status },
    {
      $set: {
        status: target,
        updatedAt: now,
        ...(target === "completed" ? { completedAt: now } : {}),
      },
      $push: {
        statusHistory: {
          status: target,
          at: now,
          by: user.id,
        },
      },
    },
    { returnDocument: "after" },
  );

  if (!updated) {
    throw ApiError.conflict(
      "This event was just updated. Refresh to see the latest status.",
    );
  }

  await notify(updated.customerId, {
    ...STEP_NOTICES[target](updated),
    link: `/dashboard/customer/bookings/${id}`,
  });

  return { _id: updated._id, status: updated.status };
}
