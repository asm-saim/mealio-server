import type { ObjectId } from "mongodb";
import { collections } from "../../config/db.js";
import type { Category } from "../../types/models.js";
import { ApiError } from "../../utils/apiError.js";
import { omitUndefined } from "../../utils/omitUndefined.js";
import { slugify } from "../../utils/slugify.js";
import type { CategoryInput, CategoryUpdateInput } from "./category.schema.js";

// Public list, with how many published packages each category has (used by the home page)
export function listCategories() {
  return collections
    .categories()
    .aggregate([
      {
        $lookup: {
          from: "packages",
          let: { cid: "$_id" },
          pipeline: [
            {
              $match: {
                $expr: { $eq: ["$categoryId", "$$cid"] },
                isDeleted: false,
                visibility: "published",
                ownerSuspended: { $ne: true },
              },
            },
            { $count: "n" },
          ],
          as: "counts",
        },
      },
      { $addFields: { packageCount: { $ifNull: [{ $first: "$counts.n" }, 0] } } },
      { $project: { counts: 0 } },
      { $sort: { createdAt: 1, _id: 1 } },
    ])
    .toArray();
}

export async function createCategory(input: CategoryInput) {
  const slug = slugify(input.name);
  if (!slug) throw ApiError.badRequest("Category name must contain letters or numbers");
  if (await collections.categories().findOne({ slug })) {
    throw ApiError.conflict("A category with this name already exists");
  }

  const now = new Date();
  const doc: Category = { ...input, slug, createdAt: now, updatedAt: now };
  const { insertedId } = await collections.categories().insertOne(doc);
  return { ...doc, _id: insertedId };
}

export async function updateCategory(id: ObjectId, input: CategoryUpdateInput) {
  const set: Partial<Category> = omitUndefined({ ...input });

  if (input.name) {
    const slug = slugify(input.name);
    if (!slug) throw ApiError.badRequest("Category name must contain letters or numbers");
    const clash = await collections.categories().findOne({ slug, _id: { $ne: id } });
    if (clash) throw ApiError.conflict("A category with this name already exists");
    set.slug = slug;
  }
  set.updatedAt = new Date();

  const updated = await collections
    .categories()
    .findOneAndUpdate({ _id: id }, { $set: set }, { returnDocument: "after" });
  if (!updated) throw ApiError.notFound("Category not found");
  return updated;
}

export async function deleteCategory(id: ObjectId) {
  const inUse = await collections.packages().countDocuments({ categoryId: id, isDeleted: false });
  if (inUse > 0) {
    throw ApiError.conflict(
      `This category is used by ${inUse} package${inUse > 1 ? "s" : ""}. Move or remove them first.`
    );
  }
  const { deletedCount } = await collections.categories().deleteOne({ _id: id });
  if (!deletedCount) throw ApiError.notFound("Category not found");
}
