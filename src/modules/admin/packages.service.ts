import { ObjectId, type Filter } from "mongodb";
import { collections } from "../../config/db.js";
import type { CateringPackage } from "../../types/models.js";
import { ApiError } from "../../utils/apiError.js";
import { escapeRegex } from "../../utils/escapeRegex.js";
import { buildMeta, getSkip } from "../../utils/pagination.js";
import { notify } from "../notifications/notification.service.js";
import type { AdminPackagesQuery } from "./admin.schema.js";
import { MANAGER_LOOKUP, MANAGER_NAME } from "./constants.js";

export async function listAdminPackages(q: AdminPackagesQuery) {
  const match: Filter<CateringPackage> = { isDeleted: false };
  if (q.visibility !== "all") match.visibility = q.visibility;
  if (q.manager) match.managerId = q.manager;
  if (q.category) match.categoryId = new ObjectId(q.category);
  if (q.search) match.name = { $regex: escapeRegex(q.search), $options: "i" };

  const [items, total] = await Promise.all([
    collections
      .packages()
      .aggregate([
        { $match: match },
        { $sort: { createdAt: -1, _id: -1 } },
        { $skip: getSkip(q.page, q.limit) },
        { $limit: q.limit },
        { $lookup: { from: "categories", localField: "categoryId", foreignField: "_id", as: "category" } },
        { $unwind: { path: "$category", preserveNullAndEmptyArrays: true } },
        MANAGER_LOOKUP,
        {
          $project: {
            name: 1,
            image: 1,
            pricePerPerson: 1,
            minGuests: 1,
            visibility: 1,
            isFeatured: 1,
            ownerSuspended: 1,
            createdAt: 1,
            managerId: 1,
            menuItemCount: { $size: { $ifNull: ["$menuItems", []] } },
            category: { _id: "$category._id", name: "$category.name", slug: "$category.slug" },
            managerName: MANAGER_NAME,
          },
        },
      ])
      .toArray(),
    collections.packages().countDocuments(match),
  ]);

  return { items, meta: buildMeta(total, q.page, q.limit) };
}

export async function moderatePackage(
  id: ObjectId,
  body: { visibility?: "published" | "hidden"; isFeatured?: boolean }
) {
  const pkg = await collections.packages().findOne({ _id: id, isDeleted: false });
  if (!pkg) throw ApiError.notFound("Package not found");

  const now = new Date();
  const set: Partial<CateringPackage> = { updatedAt: now };

  if (body.visibility) {
    set.visibility = body.visibility;
    if (body.visibility === "hidden") set.isFeatured = false;
  }
  if (body.isFeatured !== undefined) {
    const visibility = body.visibility ?? pkg.visibility;
    if (body.isFeatured && (visibility !== "published" || pkg.ownerSuspended)) {
      throw ApiError.conflict("Only published packages from active caterers can be featured.");
    }
    set.isFeatured = body.isFeatured;
  }

  await collections.packages().updateOne({ _id: id }, { $set: set });

  if (body.visibility && body.visibility !== pkg.visibility) {
    await notify(pkg.managerId, {
      title: body.visibility === "hidden" ? "Package hidden by an administrator" : "Package published",
      message:
        body.visibility === "hidden"
          ? `Your package "${pkg.name}" was hidden from customers by an administrator.`
          : `Your package "${pkg.name}" is visible to customers again.`,
      link: `/dashboard/manager/packages/${id}/edit`,
    });
  }

  return { _id: id, visibility: set.visibility ?? pkg.visibility, isFeatured: set.isFeatured ?? pkg.isFeatured };
}