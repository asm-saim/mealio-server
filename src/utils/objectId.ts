import { ObjectId } from "mongodb";
import { z } from "zod";
import { ApiError } from "./apiError.js";

// ObjectId.isValid also accepts any 12-char string, so check the length too.
const isValidId = (v: string) => v.length === 24 && ObjectId.isValid(v);

export const objectIdSchema = z.string().refine(isValidId, "Invalid id");

export const toObjectId = (id: string): ObjectId => {
  if (!isValidId(id)) throw ApiError.badRequest("Invalid id");
  return new ObjectId(id);
};