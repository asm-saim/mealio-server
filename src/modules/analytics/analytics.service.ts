import type { Document } from "mongodb";
import { collections } from "../../config/db.js";
import type { BookingStatus } from "../../types/models.js";
import { todayInDhaka } from "../../utils/dates.js";
import { MANAGER_LOOKUP, MANAGER_NAME, OPEN_PAYMENT_STATUSES } from "../admin/constants.js";

const TIME_ZONE = "Asia/Dhaka";
const STATUSES: BookingStatus[] = [
  "pending",
  "confirmed",
  "preparation",
  "in_progress",
  "completed",
  "rejected",
  "cancelled",
];
const ACCEPTED: BookingStatus[] = ["confirmed", "preparation", "in_progress"];

/* ---------- small pipeline helpers ---------- */

const countIf = (condition: Document) => ({ $sum: { $cond: [condition, 1, 0] } });
const sumIf = (condition: Document, field: string) => ({ $sum: { $cond: [condition, field, 0] } });

// A completed event that has not been paid for yet
const AWAITING: Document = {
  $and: [{ $eq: ["$status", "completed"] }, { $in: ["$paymentStatus", [...OPEN_PAYMENT_STATUSES]] }],
};

const BOOKING_ROW: Document = {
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

/* ---------- months ---------- */

function lastMonths(count: number) {
  const [year, month] = todayInDhaka().split("-").map(Number);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(year, month - 1 - (count - 1 - i), 1));
    return {
      key: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`,
      label: d.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }),
      fullLabel: d.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }),
    };
  });
}

const monthOf = (field: string): Document => ({
  $dateToString: { format: "%Y-%m", date: field, timezone: TIME_ZONE },
});

/* ---------- reusable aggregations ---------- */

async function bookingCounters(match: Document) {
  const [row] = await collections
    .bookings()
    .aggregate<{
      total: number;
      pending: number;
      confirmed: number;
      completed: number;
      awaitingCount: number;
      awaitingAmount: number;
    }>([
      { $match: match },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          pending: countIf({ $eq: ["$status", "pending"] }),
          confirmed: countIf({ $in: ["$status", ACCEPTED] }),
          completed: countIf({ $eq: ["$status", "completed"] }),
          awaitingCount: countIf(AWAITING),
          awaitingAmount: sumIf(AWAITING, "$totalAmount"),
        },
      },
    ])
    .toArray();

  return {
    total: row?.total ?? 0,
    pending: row?.pending ?? 0,
    confirmed: row?.confirmed ?? 0,
    completed: row?.completed ?? 0,
    awaitingCount: row?.awaitingCount ?? 0,
    awaitingAmount: row?.awaitingAmount ?? 0,
  };
}

// Money only counts once the payment has been verified (status "paid")
async function paidTotals(match: Document) {
  const [row] = await collections
    .transactions()
    .aggregate<{ total: number; count: number }>([
      { $match: { ...match, status: "paid" } },
      { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } },
    ])
    .toArray();
  return { total: row?.total ?? 0, count: row?.count ?? 0 };
}

async function statusDistribution(match: Document) {
  const rows = await collections
    .bookings()
    .aggregate<{ _id: BookingStatus; count: number }>([
      { $match: match },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ])
    .toArray();
  return STATUSES.map((status) => ({ status, count: rows.find((r) => r._id === status)?.count ?? 0 }));
}

// Paid amount (by payment date) and requested bookings (by request date) for each of the last N months
async function monthlySeries(transactionMatch: Document, bookingMatch: Document, months: number) {
  const window = lastMonths(months);
  const start = new Date(`${window[0].key}-01T00:00:00+06:00`); // Bangladesh has no daylight saving

  const [paid, requested] = await Promise.all([
    collections
      .transactions()
      .aggregate<{ _id: string; amount: number }>([
        { $match: { ...transactionMatch, status: "paid", paidAt: { $gte: start } } },
        { $group: { _id: monthOf("$paidAt"), amount: { $sum: "$amount" } } },
      ])
      .toArray(),
    collections
      .bookings()
      .aggregate<{ _id: string; bookings: number }>([
        { $match: { ...bookingMatch, createdAt: { $gte: start } } },
        { $group: { _id: monthOf("$createdAt"), bookings: { $sum: 1 } } },
      ])
      .toArray(),
  ]);

  return window.map((m) => ({
    month: m.key,
    label: m.label,
    fullLabel: m.fullLabel,
    amount: paid.find((r) => r._id === m.key)?.amount ?? 0,
    bookings: requested.find((r) => r._id === m.key)?.bookings ?? 0,
  }));
}

function popularPackages(match: Document, limit = 5) {
  return collections
    .bookings()
    .aggregate([
      { $match: { ...match, status: { $nin: ["rejected", "cancelled"] } } },
      { $sort: { createdAt: -1 } }, // so $first below is the most recent snapshot
      {
        $group: {
          _id: "$packageId",
          name: { $first: "$packageSnapshot.name" },
          image: { $first: "$packageSnapshot.image" },
          bookings: { $sum: 1 },
          guests: { $sum: "$guestCount" },
          revenue: sumIf({ $eq: ["$paymentStatus", "paid"] }, "$totalAmount"),
        },
      },
      { $sort: { bookings: -1, revenue: -1, _id: 1 } },
      { $limit: limit },
      { $project: { _id: 0, packageId: { $toString: "$_id" }, name: 1, image: 1, bookings: 1, guests: 1, revenue: 1 } },
    ])
    .toArray();
}

function recentBookings(match: Document, limit: number, withCaterer: boolean) {
  return collections
    .bookings()
    .aggregate([
      { $match: match },
      { $sort: { createdAt: -1, _id: -1 } },
      { $limit: limit },
      ...(withCaterer ? [MANAGER_LOOKUP] : []),
      { $project: { ...BOOKING_ROW, ...(withCaterer ? { managerName: MANAGER_NAME } : {}) } },
    ])
    .toArray();
}

// Completed events nobody has paid for, longest waiting first
function awaitingPayment(match: Document, limit: number) {
  return collections
    .bookings()
    .aggregate([
      { $match: { ...match, status: "completed", paymentStatus: { $in: [...OPEN_PAYMENT_STATUSES] } } },
      { $sort: { completedAt: 1, _id: 1 } },
      { $limit: limit },
      MANAGER_LOOKUP,
      { $project: { ...BOOKING_ROW, completedAt: 1, managerName: MANAGER_NAME } },
    ])
    .toArray();
}

// Total bookings, completed events and paid revenue for each catering manager
function bookingsPerManager(limit = 8) {
  return collections
    .bookings()
    .aggregate([
      {
        $group: {
          _id: "$managerId",
          bookings: { $sum: 1 },
          completed: countIf({ $eq: ["$status", "completed"] }),
          revenue: sumIf({ $eq: ["$paymentStatus", "paid"] }, "$totalAmount"),
        },
      },
      { $sort: { bookings: -1, revenue: -1, _id: 1 } },
      { $limit: limit },
      { $addFields: { managerId: "$_id" } }, // MANAGER_LOOKUP reads $managerId
      MANAGER_LOOKUP,
      {
        $project: {
          _id: 0,
          managerId: 1,
          name: { $ifNull: [MANAGER_NAME, "Unknown caterer"] },
          bookings: 1,
          completed: 1,
          revenue: 1,
        },
      },
    ])
    .toArray();
}

/* ---------- the three dashboards ---------- */

export async function customerAnalytics(userId: string, months: number) {
  const mine = { customerId: userId };

  const [counters, paid, distribution, monthly, recent] = await Promise.all([
    bookingCounters(mine),
    paidTotals(mine),
    statusDistribution(mine),
    monthlySeries(mine, mine, months),
    recentBookings(mine, 5, false),
  ]);

  return {
    stats: {
      totalBookings: counters.total,
      pending: counters.pending,
      confirmed: counters.confirmed,
      completed: counters.completed,
      totalPaid: paid.total,
      paymentsMade: paid.count,
      awaitingCount: counters.awaitingCount,
      awaitingAmount: counters.awaitingAmount,
    },
    statusDistribution: distribution,
    monthly,
    recent,
  };
}

export async function managerAnalytics(userId: string, months: number) {
  const mine = { managerId: userId };

  const [counters, paid, packageRows, distribution, monthly, popular, recent] = await Promise.all([
    bookingCounters(mine),
    paidTotals(mine),
    collections
      .packages()
      .aggregate<{ total: number; published: number }>([
        { $match: { managerId: userId, isDeleted: false } },
        { $group: { _id: null, total: { $sum: 1 }, published: countIf({ $eq: ["$visibility", "published"] }) } },
      ])
      .toArray(),
    statusDistribution(mine),
    monthlySeries(mine, mine, months),
    popularPackages(mine),
    recentBookings(mine, 5, false),
  ]);

  return {
    stats: {
      packages: packageRows[0]?.total ?? 0,
      publishedPackages: packageRows[0]?.published ?? 0,
      totalRequests: counters.total,
      pending: counters.pending,
      confirmed: counters.confirmed,
      completed: counters.completed,
      revenue: paid.total,
      successfulTransactions: paid.count,
      awaitingCount: counters.awaitingCount,
      awaitingAmount: counters.awaitingAmount,
    },
    statusDistribution: distribution,
    monthly,
    popularPackages: popular,
    recent,
  };
}

export async function adminAnalytics(months: number) {
  const all = {};

  const [roleRows, packageRows, counters, paid, distribution, monthly, popular, perManager, awaiting, recent] =
    await Promise.all([
      collections
        .users()
        .aggregate<{ _id: string; total: number; active: number }>([
          {
            $group: {
              _id: { $ifNull: ["$role", "customer"] },
              total: { $sum: 1 },
              active: countIf({ $ne: ["$isActive", false] }),
            },
          },
        ])
        .toArray(),
      collections
        .packages()
        .aggregate<{ total: number; published: number }>([
          { $match: { isDeleted: false } },
          {
            $group: {
              _id: null,
              total: { $sum: 1 },
              published: countIf({
                $and: [{ $eq: ["$visibility", "published"] }, { $ne: ["$ownerSuspended", true] }],
              }),
            },
          },
        ])
        .toArray(),
      bookingCounters(all),
      paidTotals(all),
      statusDistribution(all),
      monthlySeries(all, all, months),
      popularPackages(all),
      bookingsPerManager(),
      awaitingPayment(all, 5),
      recentBookings(all, 6, true),
    ]);

  const role = (name: string) => roleRows.find((r) => r._id === name);

  return {
    stats: {
      customers: role("customer")?.total ?? 0,
      managers: role("manager")?.total ?? 0,
      activeManagers: role("manager")?.active ?? 0,
      packages: packageRows[0]?.total ?? 0,
      publishedPackages: packageRows[0]?.published ?? 0,
      totalBookings: counters.total,
      completedEvents: counters.completed,
      revenue: paid.total,
      successfulTransactions: paid.count,
      awaitingCount: counters.awaitingCount,
      awaitingAmount: counters.awaitingAmount,
    },
    statusDistribution: distribution,
    monthly,
    popularPackages: popular,
    bookingsPerManager: perManager,
    awaiting,
    recent,
  };
}