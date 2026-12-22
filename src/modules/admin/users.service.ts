import type { Document, Filter } from "mongodb";
import { collections } from "../../config/db.js";
import type { AuthUser } from "../../types/auth.js";
import type { Booking, Role } from "../../types/models.js";
import { ApiError } from "../../utils/apiError.js";
import { escapeRegex } from "../../utils/escapeRegex.js";
import { buildMeta, getSkip } from "../../utils/pagination.js";
import { findUserById, userIdFilter } from "../../utils/userLookup.js";
import { notify } from "../notifications/notification.service.js";
import type { UsersQuery } from "./admin.schema.js";
import { ACTIVE_BOOKING_STATUSES, OPEN_PAYMENT_STATUSES } from "./constants.js";

const ROLE_LABEL: Record<Role, string> = {
  customer: "customer",
  manager: "catering manager",
  admin: "admin",
};

function buildMatch(q: UsersQuery): Document {
  const and: Document[] = [];
  if (q.role === "customer") and.push({ $or: [{ role: "customer" }, { role: { $exists: false } }] });
  else if (q.role !== "all") and.push({ role: q.role });
  if (q.status === "active") and.push({ isActive: { $ne: false } });
  if (q.status === "inactive") and.push({ isActive: false });
  if (q.search) {
    const rx = { $regex: escapeRegex(q.search), $options: "i" };
    and.push({ $or: [{ name: rx }, { email: rx }] });
  }
  return and.length ? { $and: and } : {};
}

export async function listUsers(q: UsersQuery) {
  const match = buildMatch(q);

  const [items, total] = await Promise.all([
    collections
      .users()
      .aggregate([
        { $match: match },
        { $sort: { createdAt: -1, _id: -1 } },
        { $skip: getSkip(q.page, q.limit) },
        { $limit: q.limit },
        { $addFields: { uid: { $toString: "$_id" } } },
        {
          $lookup: {
            from: "bookings",
            let: { uid: "$uid" },
            pipeline: [
              {
                $match: {
                  $expr: { $or: [{ $eq: ["$customerId", "$$uid"] }, { $eq: ["$managerId", "$$uid"] }] },
                },
              },
              { $count: "n" },
            ],
            as: "bk",
          },
        },
        {
          $lookup: {
            from: "packages",
            let: { uid: "$uid" },
            pipeline: [
              { $match: { isDeleted: false, $expr: { $eq: ["$managerId", "$$uid"] } } },
              { $count: "n" },
            ],
            as: "pk",
          },
        },
        {
          $project: {
            name: 1,
            email: 1,
            image: 1,
            phone: 1,
            createdAt: 1,
            businessName: 1,
            role: { $ifNull: ["$role", "customer"] },
            isActive: { $ne: ["$isActive", false] },
            bookingCount: { $ifNull: [{ $first: "$bk.n" }, 0] },
            packageCount: { $ifNull: [{ $first: "$pk.n" }, 0] },
          },
        },
      ])
      .toArray(),
    collections.users().countDocuments(match),
  ]);

  return { items, meta: buildMeta(total, q.page, q.limit) };
}

export async function managerOptions() {
  const managers = await collections
    .users()
    .find({ role: "manager" }, { projection: { name: 1, businessName: 1, isActive: 1 } })
    .sort({ businessName: 1, name: 1 })
    .limit(200)
    .toArray();

  return managers.map((m) => ({
    id: String(m._id),
    name: `${m.businessName ?? m.name}${m.isActive === false ? " (deactivated)" : ""}`,
  }));
}

export async function lookupUser(email: string) {
  const user = await collections.users().findOne({ email });
  if (!user) {
    throw ApiError.notFound(
      "No account found with this email. Ask them to register on Mealio first, then authorize them here."
    );
  }
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    image: user.image ?? null,
    role: (user.role ?? "customer") as Role,
    isActive: user.isActive !== false,
  };
}

export async function getUserDetail(id: string) {
  const user = await findUserById(id);
  if (!user) throw ApiError.notFound("User not found");

  const uid = String(user._id);
  const role: Role = user.role ?? "customer";
  const side = role === "manager" ? { managerId: uid } : { customerId: uid };

  const [bookings, packages, paid] = await Promise.all([
    collections
      .bookings()
      .aggregate<{ total: number; completed: number }>([
        { $match: side },
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            completed: { $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] } },
          },
        },
      ])
      .toArray(),
    collections
      .packages()
      .aggregate<{ total: number; published: number }>([
        { $match: { managerId: uid, isDeleted: false } },
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            published: { $sum: { $cond: [{ $eq: ["$visibility", "published"] }, 1, 0] } },
          },
        },
      ])
      .toArray(),
    collections
      .transactions()
      .aggregate<{ total: number }>([
        { $match: { status: "paid", ...side } },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ])
      .toArray(),
  ]);

  return {
    id: uid,
    name: user.name,
    email: user.email,
    image: user.image ?? null,
    phone: user.phone ?? "",
    role,
    isActive: user.isActive !== false,
    emailVerified: Boolean(user.emailVerified),
    createdAt: user.createdAt ?? null,
    business:
      role === "manager"
        ? {
            businessName: user.businessName ?? "",
            businessDescription: user.businessDescription ?? "",
            businessPhone: user.businessPhone ?? "",
            businessAddress: user.businessAddress ?? "",
            businessImage: user.businessImage ?? null,
          }
        : null,
    stats: {
      bookings: bookings[0]?.total ?? 0,
      completed: bookings[0]?.completed ?? 0,
      packages: packages[0]?.total ?? 0,
      published: packages[0]?.published ?? 0,
      paidTotal: paid[0]?.total ?? 0, // customers: total paid. managers: total received.
    },
  };
}

const otherActiveAdmins = (excludeUid: string) =>
  collections.users().countDocuments({
    role: "admin",
    isActive: { $ne: false },
    $nor: [userIdFilter(excludeUid)],
  });

// A user with live bookings must not lose the role those bookings belong to
async function assertNoOpenWork(uid: string, role: Role) {
  if (role === "admin") return;
  const side = role === "manager" ? "managerId" : "customerId";
  const filter = {
    [side]: uid,
    $or: [
      { status: { $in: [...ACTIVE_BOOKING_STATUSES] } },
      { status: "completed", paymentStatus: { $in: [...OPEN_PAYMENT_STATUSES] } },
    ],
  } as Filter<Booking>;

  if (await collections.bookings().countDocuments(filter, { limit: 1 })) {
    throw ApiError.conflict(
      role === "manager"
        ? "This caterer still has active events or completed events that haven't been paid yet. Finish or cancel them first."
        : "This user still has active bookings or unpaid completed events. Finish or cancel them first."
    );
  }
}

export async function changeRole(actor: AuthUser, targetId: string, role: Role, businessName?: string) {
  const target = await findUserById(targetId);
  if (!target) throw ApiError.notFound("User not found");

  const uid = String(target._id);
  const current: Role = target.role ?? "customer";

  if (uid === actor.id) throw ApiError.badRequest("You can't change your own role.");
  if (current === role) throw ApiError.conflict(`This user is already a ${ROLE_LABEL[role]}.`);
  if (current === "admin" && (await otherActiveAdmins(uid)) === 0) {
    throw ApiError.conflict("This is the only active admin, so their role can't be changed.");
  }
  await assertNoOpenWork(uid, current);

  const now = new Date();
  await collections.users().updateOne(userIdFilter(uid), {
    $set: {
      role,
      updatedAt: now,
      ...(role === "manager" && businessName && !target.businessName ? { businessName } : {}),
    },
  });

  // Someone who is no longer a caterer must not keep selling packages
  if (current === "manager") {
    await collections
      .packages()
      .updateMany(
        { managerId: uid, isDeleted: false },
        { $set: { visibility: "hidden", isFeatured: false, updatedAt: now } }
      );
  }

  await notify(uid, {
    title: `Your role is now: ${ROLE_LABEL[role]}`,
    message:
      role === "manager"
        ? "An administrator authorized your account as a catering manager. Add your business details, then create your first package."
        : `An administrator changed your account role to ${ROLE_LABEL[role]}.`,
    link: role === "manager" ? "/dashboard/manager/profile" : "/dashboard",
  });

  return { id: uid, role };
}

export async function setUserActive(actor: AuthUser, targetId: string, isActive: boolean) {
  const target = await findUserById(targetId);
  if (!target) throw ApiError.notFound("User not found");

  const uid = String(target._id);
  if (uid === actor.id) throw ApiError.badRequest("You can't deactivate your own account.");
  if ((target.isActive !== false) === isActive) return { id: uid, isActive };

  if (!isActive && target.role === "admin" && (await otherActiveAdmins(uid)) === 0) {
    throw ApiError.conflict("This is the only active admin, so it can't be deactivated.");
  }

  const now = new Date();
  await collections.users().updateOne(userIdFilter(uid), { $set: { isActive, updatedAt: now } });

  // A deactivated caterer's packages leave the website, and return when reactivated
  if (target.role === "manager") {
    await collections
      .packages()
      .updateMany(
        { managerId: uid, isDeleted: false },
        isActive
          ? { $unset: { ownerSuspended: "" }, $set: { updatedAt: now } }
          : { $set: { ownerSuspended: true, isFeatured: false, updatedAt: now } }
      );
  }
  return { id: uid, isActive };
}