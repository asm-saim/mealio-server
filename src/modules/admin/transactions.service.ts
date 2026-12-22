import type { Filter } from "mongodb";
import { collections } from "../../config/db.js";
import type { Transaction, TransactionStatus } from "../../types/models.js";
import { escapeRegex } from "../../utils/escapeRegex.js";
import { buildMeta, getSkip } from "../../utils/pagination.js";
import type { AdminTransactionsQuery } from "./admin.schema.js";
import { MANAGER_LOOKUP, MANAGER_NAME, OPEN_PAYMENT_STATUSES } from "./constants.js";

export async function listAdminTransactions(q: AdminTransactionsQuery) {
  const match: Filter<Transaction> = {};
  if (q.status !== "all") match.status = q.status;
  if (q.manager) match.managerId = q.manager;
  if (q.search) {
    const rx = { $regex: escapeRegex(q.search), $options: "i" };
    match.$or = [{ transactionId: rx }, { customerName: rx }];
  }

  const [items, total] = await Promise.all([
    collections
      .transactions()
      .aggregate([
        { $match: match },
        { $sort: { createdAt: -1, _id: -1 } },
        { $skip: getSkip(q.page, q.limit) },
        { $limit: q.limit },
        MANAGER_LOOKUP,
        {
          $project: {
            transactionId: 1,
            bookingId: 1,
            packageName: 1,
            customerName: 1,
            amount: 1,
            currency: 1,
            method: 1,
            methodDetail: 1,
            status: 1,
            failureReason: 1,
            paidAt: 1,
            createdAt: 1,
            managerName: MANAGER_NAME,
          },
        },
      ])
      .toArray(),
    collections.transactions().countDocuments(match),
  ]);

  return { items, meta: buildMeta(total, q.page, q.limit) };
}

export async function transactionsSummary() {
  const [byStatus, awaiting] = await Promise.all([
    collections
      .transactions()
      .aggregate<{ _id: TransactionStatus; total: number; count: number }>([
        { $group: { _id: "$status", total: { $sum: "$amount" }, count: { $sum: 1 } } },
      ])
      .toArray(),
    collections
      .bookings()
      .aggregate<{ total: number; count: number }>([
        { $match: { status: "completed", paymentStatus: { $in: [...OPEN_PAYMENT_STATUSES] } } },
        { $group: { _id: null, total: { $sum: "$totalAmount" }, count: { $sum: 1 } } },
      ])
      .toArray(),
  ]);

  const get = (status: TransactionStatus) => byStatus.find((row) => row._id === status);

  return {
    totalRevenue: get("paid")?.total ?? 0,
    paidCount: get("paid")?.count ?? 0,
    pendingCount: get("pending")?.count ?? 0,
    failedCount: get("failed")?.count ?? 0,
    refundedCount: get("refunded")?.count ?? 0,
    refundedAmount: get("refunded")?.total ?? 0,
    awaitingAmount: awaiting[0]?.total ?? 0,
    awaitingCount: awaiting[0]?.count ?? 0,
  };
}