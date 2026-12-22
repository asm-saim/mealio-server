import type { Document } from "mongodb";

export const ACTIVE_BOOKING_STATUSES = ["pending", "confirmed", "preparation", "in_progress"] as const;
export const OPEN_PAYMENT_STATUSES = ["unpaid", "pending", "failed"] as const;

// Adds the caterer's name to rows that only store a managerId
export const MANAGER_LOOKUP: Document = {
  $lookup: {
    from: "user",
    let: { mid: "$managerId" },
    pipeline: [
      { $match: { $expr: { $eq: [{ $toString: "$_id" }, "$$mid"] } } },
      { $project: { name: 1, businessName: 1 } },
    ],
    as: "mgr",
  },
};

export const MANAGER_NAME: Document = {
  $ifNull: [{ $first: "$mgr.businessName" }, { $first: "$mgr.name" }],
};