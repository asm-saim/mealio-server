import type { RequestHandler } from "express";
import type { Role } from "../types/models.js";
import { ApiError } from "../utils/apiError.js";

// Always place AFTER verifyJWT
export const requireRole =
  (...allowed: Role[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!allowed.includes(req.user.role)) return next(ApiError.forbidden());
    next();
  };