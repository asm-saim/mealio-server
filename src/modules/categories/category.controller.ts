import { asyncHandler } from "../../utils/asyncHandler.js";
import { toObjectId } from "../../utils/objectId.js";
import type { IdParams } from "../../utils/schemas.js";
import { getValidated } from "../../utils/validated.js";
import type { CategoryInput, CategoryUpdateInput } from "./category.schema.js";
import * as service from "./category.service.js";

export const getCategories = asyncHandler(async (_req, res) => {
  res.json({ success: true, data: await service.listCategories() });
});

export const postCategory = asyncHandler(async (_req, res) => {
  const { body } = getValidated<{ body: CategoryInput }>(res);
  res.status(201).json({ success: true, data: await service.createCategory(body) });
});

export const patchCategory = asyncHandler(async (_req, res) => {
  const { params, body } = getValidated<{ params: IdParams; body: CategoryUpdateInput }>(res);
  res.json({ success: true, data: await service.updateCategory(toObjectId(params.id), body) });
});

export const removeCategory = asyncHandler(async (_req, res) => {
  const { params } = getValidated<{ params: IdParams }>(res);
  await service.deleteCategory(toObjectId(params.id));
  res.json({ success: true, message: "Category deleted" });
});