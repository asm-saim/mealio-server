import { ObjectId, type Document, type Filter } from "mongodb";
import { collections } from "../../config/db.js";
import type { AuthUser } from "../../types/auth.js";
import type { CateringPackage, MenuItem } from "../../types/models.js";
import { ApiError } from "../../utils/apiError.js";
import { escapeRegex } from "../../utils/escapeRegex.js";
import { omitUndefined } from "../../utils/omitUndefined.js";
import { assertOwner } from "../../utils/ownership.js";
import { PUBLIC_PACKAGE_MATCH as PUBLIC_MATCH } from "../../utils/publicMatch.js";
import { buildMeta, getSkip } from "../../utils/pagination.js";
import { findUserById } from "../../utils/userLookup.js";
import { notify } from "../notifications/notification.service.js";
import type {
  CreatePackageInput,
  ListPackagesQuery,
  MenuItemInput,
  MinePackagesQuery,
  UpdatePackageInput,
} from "./package.schema.js";

const ACTIVE_BOOKING_STATUSES = [
  "pending",
  "confirmed",
  "preparation",
  "in_progress",
] as const;

const SORTS: Record<ListPackagesQuery["sort"], Document> = {
  newest: { createdAt: -1, _id: -1 },
  price_asc: { pricePerPerson: 1, _id: 1 },
  price_desc: { pricePerPerson: -1, _id: 1 },
};

// Cards never carry the full menu; the detail endpoint does
const CARD_PROJECTION: Document = {
  name: 1,
  description: 1,
  image: 1,
  pricePerPerson: 1,
  minGuests: 1,
  isFeatured: 1,
  visibility: 1,
  createdAt: 1,
  menuItemCount: { $size: { $ifNull: ["$menuItems", []] } },
  category: {
    _id: "$category._id",
    name: "$category.name",
    slug: "$category.slug",
  },
};

const CATEGORY_LOOKUP: Document[] = [
  {
    $lookup: {
      from: "categories",
      localField: "categoryId",
      foreignField: "_id",
      as: "category",
    },
  },
  {
    $unwind: {
      path: "$category",
      preserveNullAndEmptyArrays: true,
    },
  },
];

const cardPipeline = (
  match: Document,
  sort: Document,
  limit: number,
  skip = 0,
): Document[] => [
  { $match: match },
  { $sort: sort },
  ...(skip ? [{ $skip: skip }] : []),
  { $limit: limit },
  ...CATEGORY_LOOKUP,
  { $project: CARD_PROJECTION },
];

async function resolveCategoryId(value: string): Promise<ObjectId | null> {
  if (value.length === 24 && ObjectId.isValid(value)) {
    return new ObjectId(value);
  }

  const category = await collections
    .categories()
    .findOne({ slug: value }, { projection: { _id: 1 } });

  return category?._id ?? null;
}

async function toCategoryId(value: string): Promise<ObjectId> {
  const _id = new ObjectId(value);

  const exists = await collections
    .categories()
    .countDocuments({ _id }, { limit: 1 });

  if (!exists) {
    throw ApiError.badRequest("Selected category does not exist", [
      {
        field: "categoryId",
        message: "Selected category does not exist",
      },
    ]);
  }

  return _id;
}

const toMenuItems = (items: MenuItemInput[]): MenuItem[] =>
  items.map((item) => ({
    _id: item._id ? new ObjectId(item._id) : new ObjectId(),
    name: item.name,
    description: item.description,
    category: item.category,
    ...(item.image ? { image: item.image } : {}),
  }));

/* ---------------------------- public ---------------------------- */

export async function listPublicPackages(query: ListPackagesQuery) {
  const { search, category, minPrice, maxPrice, sort, page, limit } = query;

  const match: Filter<CateringPackage> = { ...PUBLIC_MATCH };

  if (search) {
    match.name = { $regex: escapeRegex(search), $options: "i" };
  }

  if (category) {
    const categoryId = await resolveCategoryId(category);

    if (!categoryId) {
      return {
        items: [],
        meta: buildMeta(0, page, limit),
      };
    }

    match.categoryId = categoryId;
  }

  if (minPrice !== undefined || maxPrice !== undefined) {
    match.pricePerPerson = {
      ...(minPrice !== undefined && { $gte: minPrice }),
      ...(maxPrice !== undefined && { $lte: maxPrice }),
    };
  }

  const [items, total] = await Promise.all([
    collections
      .packages()
      .aggregate(cardPipeline(match, SORTS[sort], limit, getSkip(page, limit)))
      .toArray(),

    collections.packages().countDocuments(match),
  ]);

  return {
    items,
    meta: buildMeta(total, page, limit),
  };
}

// Featured first; fill with newest packages if necessary
export async function getFeaturedPackages(limit: number) {
  const featured = await collections
    .packages()
    .aggregate(
      cardPipeline({ ...PUBLIC_MATCH, isFeatured: true }, SORTS.newest, limit),
    )
    .toArray();

  if (featured.length >= limit) return featured;

  const filler = await collections
    .packages()
    .aggregate(
      cardPipeline(
        {
          ...PUBLIC_MATCH,
          _id: { $nin: featured.map((p) => p._id) },
        },
        SORTS.newest,
        limit - featured.length,
      ),
    )
    .toArray();

  return [...featured, ...filler];
}

export async function getPublicPackage(id: ObjectId) {
  const pkg = await collections
    .packages()
    .findOne({ _id: id, ...PUBLIC_MATCH });

  if (!pkg) {
    throw ApiError.notFound("Package not found");
  }

  const [category, manager] = await Promise.all([
    collections
      .categories()
      .findOne({ _id: pkg.categoryId }, { projection: { name: 1, slug: 1 } }),

    findUserById(pkg.managerId, {
      name: 1,
      image: 1,
      businessName: 1,
      businessDescription: 1,
      businessImage: 1,
      businessAddress: 1,
      businessPhone: 1,
    }),
  ]);

  const { managerId: _managerId, isDeleted: _isDeleted, ...rest } = pkg;

  return {
    ...rest,
    category,
    manager: manager
      ? {
          name: manager.name,
          businessName: manager.businessName ?? manager.name,
          businessDescription: manager.businessDescription ?? null,
          businessImage: manager.businessImage ?? manager.image ?? null,
          address: manager.businessAddress ?? null,
          phone: manager.businessPhone ?? null,
        }
      : null,
  };
}

/* ---------------------------- manager ---------------------------- */

export async function listManagerPackages(
  user: AuthUser,
  query: MinePackagesQuery,
) {
  const { search, status, page, limit } = query;

  const match: Filter<CateringPackage> = {
    managerId: user.id,
    isDeleted: false,
  };

  if (status !== "all") {
    match.visibility = status;
  }

  if (search) {
    match.name = { $regex: escapeRegex(search), $options: "i" };
  }

  const [items, total] = await Promise.all([
    collections
      .packages()
      .aggregate(cardPipeline(match, SORTS.newest, limit, getSkip(page, limit)))
      .toArray(),

    collections.packages().countDocuments(match),
  ]);

  return {
    items,
    meta: buildMeta(total, page, limit),
  };
}

// Full document (including hidden ones) for the edit form
export async function getManagerPackage(id: ObjectId, user: AuthUser) {
  const pkg = await collections
    .packages()
    .findOne({ _id: id, isDeleted: false });

  if (!pkg) {
    throw ApiError.notFound("Package not found");
  }

  assertOwner(pkg.managerId, user, { allowAdmin: true });

  return pkg;
}

export async function createPackage(user: AuthUser, input: CreatePackageInput) {
  const now = new Date();

  const doc: CateringPackage = {
    name: input.name,
    description: input.description,
    categoryId: await toCategoryId(input.categoryId),
    image: input.image,
    gallery: input.gallery ?? [],
    pricePerPerson: input.pricePerPerson,
    minGuests: input.minGuests,
    menuItems: toMenuItems(input.menuItems),
    additionalInfo: input.additionalInfo,
    managerId: user.id,
    visibility: input.visibility ?? "published",
    isFeatured: false,
    isDeleted: false,
    createdAt: now,
    updatedAt: now,
  };

  const { insertedId } = await collections.packages().insertOne(doc);

  return {
    ...doc,
    _id: insertedId,
  };
}

export async function updatePackage(
  id: ObjectId,
  user: AuthUser,
  input: UpdatePackageInput,
) {
  const existing = await collections
    .packages()
    .findOne({ _id: id, isDeleted: false });

  if (!existing) {
    throw ApiError.notFound("Package not found");
  }

  assertOwner(existing.managerId, user, { allowAdmin: true });

  const { categoryId, menuItems, ...rest } = input;

  const set: Partial<CateringPackage> = omitUndefined({ ...rest });

  if (categoryId) {
    set.categoryId = await toCategoryId(categoryId);
  }

  if (menuItems) {
    set.menuItems = toMenuItems(menuItems);
  }

  set.updatedAt = new Date();

  const updated = await collections
    .packages()
    .findOneAndUpdate(
      { _id: id, isDeleted: false },
      { $set: set },
      { returnDocument: "after" },
    );

  if (!updated) {
    throw ApiError.notFound("Package not found");
  }

  // Notify the package manager when an admin updates their package
  if (user.role === "admin") {
    await notify(existing.managerId, {
      title: "Package updated by an administrator",
      message: `An administrator edited your package "${updated.name}".`,
      link: `/dashboard/manager/packages/${id}/edit`,
    });
  }

  return updated;
}

// Soft delete: bookings keep their own snapshot, so history stays intact
export async function deletePackage(id: ObjectId, user: AuthUser) {
  const pkg = await collections
    .packages()
    .findOne({ _id: id, isDeleted: false });

  if (!pkg) {
    throw ApiError.notFound("Package not found");
  }

  assertOwner(pkg.managerId, user, { allowAdmin: true });

  const active = await collections.bookings().countDocuments({
    packageId: id,
    status: { $in: [...ACTIVE_BOOKING_STATUSES] },
  });

  if (active > 0) {
    throw ApiError.conflict(
      `This package has ${active} active booking${active > 1 ? "s" : ""}. Hide it instead, or delete it after those events are finished.`,
    );
  }

  const now = new Date();

  await collections.packages().updateOne(
    { _id: id },
    {
      $set: {
        isDeleted: true,
        deletedAt: now,
        visibility: "hidden",
        isFeatured: false,
        updatedAt: now,
      },
    },
  );

  // Notify the package manager when an admin deletes their package
  if (user.role === "admin") {
    await notify(pkg.managerId, {
      title: "Package removed by an administrator",
      message: `Your package "${pkg.name}" was removed by an administrator.`,
      link: "/dashboard/manager/packages",
    });
  }
}
