import { asyncHandler } from "../../utils/asyncHandler.js";
import { toObjectId } from "../../utils/objectId.js";
import { getUser } from "../../utils/ownership.js";
import type { IdParams } from "../../utils/schemas.js";
import { getValidated } from "../../utils/validated.js";
import type {
  CreatePackageInput,
  FeaturedQuery,
  ListPackagesQuery,
  MinePackagesQuery,
  UpdatePackageInput,
} from "./package.schema.js";
import * as service from "./package.service.js";

export const getPackages = asyncHandler(async (_req, res) => {
  const { query } = getValidated<{ query: ListPackagesQuery }>(res);
  const { items, meta } = await service.listPublicPackages(query);
  res.json({ success: true, data: items, meta });
});

export const getFeatured = asyncHandler(async (_req, res) => {
  const { query } = getValidated<{ query: FeaturedQuery }>(res);
  res.json({ success: true, data: await service.getFeaturedPackages(query.limit) });
});

export const getPackage = asyncHandler(async (_req, res) => {
  const { params } = getValidated<{ params: IdParams }>(res);
  res.json({ success: true, data: await service.getPublicPackage(toObjectId(params.id)) });
});

export const getMinePackages = asyncHandler(async (req, res) => {
  const { query } = getValidated<{ query: MinePackagesQuery }>(res);
  const { items, meta } = await service.listManagerPackages(getUser(req), query);
  res.json({ success: true, data: items, meta });
});

export const getMinePackage = asyncHandler(async (req, res) => {
  const { params } = getValidated<{ params: IdParams }>(res);
  res.json({
    success: true,
    data: await service.getManagerPackage(toObjectId(params.id), getUser(req)),
  });
});

export const postPackage = asyncHandler(async (req, res) => {
  const { body } = getValidated<{ body: CreatePackageInput }>(res);
  res.status(201).json({ success: true, data: await service.createPackage(getUser(req), body) });
});

export const patchPackage = asyncHandler(async (req, res) => {
  const { params, body } = getValidated<{ params: IdParams; body: UpdatePackageInput }>(res);
  res.json({
    success: true,
    data: await service.updatePackage(toObjectId(params.id), getUser(req), body),
  });
});

export const removePackage = asyncHandler(async (req, res) => {
  const { params } = getValidated<{ params: IdParams }>(res);
  await service.deletePackage(toObjectId(params.id), getUser(req));
  res.json({ success: true, message: "Package deleted" });
});