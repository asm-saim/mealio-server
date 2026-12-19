import { ObjectId, type Document, type Filter } from "mongodb";
import { collections } from "../config/db.js";

// Better Auth stores _id as an ObjectId, but accept a plain string too
export function userIdFilter(id: string): Filter<Document> {
  return (
    id.length === 24 && ObjectId.isValid(id)
      ? { $or: [{ _id: new ObjectId(id) }, { _id: id }] }
      : { _id: id }
  ) as Filter<Document>;
}

export const findUserById = (id: string, projection?: Document) =>
  collections.users().findOne(userIdFilter(id), projection ? { projection } : undefined);