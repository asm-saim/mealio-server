import type { Request } from "express";
import type { AuthUser } from "../types/auth.js";
import { ApiError } from "./apiError.js";

// Typed access to the authenticated user without `!`
export function getUser(req: Request): AuthUser {
  if (!req.user) throw ApiError.unauthorized();
  return req.user;
}

// Throws 403 unless the user owns the resource (admins pass only if allowAdmin is true)
export function assertOwner(
  ownerId: string,
  user: AuthUser,
  options: { allowAdmin?: boolean } = {}
) {
  if (options.allowAdmin && user.role === "admin") return;
  if (ownerId !== user.id) {
    throw ApiError.forbidden("You do not have access to this resource");
  }
}