import type { RequestHandler } from "express";
import type { ZodType } from "zod";
import { ApiError } from "../utils/apiError.js";

type Schemas = { body?: ZodType; query?: ZodType; params?: ZodType };

export const validate =
  (schemas: Schemas): RequestHandler =>
  (req, res, next) => {
    const validated: { body?: unknown; query?: unknown; params?: unknown } = {};
    const errors: { field: string; message: string }[] = [];

    for (const key of ["body", "query", "params"] as const) {
      const schema = schemas[key];
      if (!schema) continue;

      const result = schema.safeParse(req[key]);
      if (result.success) {
        validated[key] = result.data;
      } else {
        for (const issue of result.error.issues) {
          const path = issue.path.join(".");
          errors.push({
            field: key === "body" ? path || "body" : [key, path].filter(Boolean).join("."),
            message: issue.message,
          });
        }
      }
    }

    if (errors.length) return next(ApiError.badRequest("Validation failed", errors));

    if (validated.body !== undefined) req.body = validated.body;
    res.locals.validated = validated;
    next();
  };