import type { ErrorRequestHandler, RequestHandler } from "express";
import { env } from "../config/env.js";
import { ApiError } from "../utils/apiError.js";

export const notFound: RequestHandler = (req, _res, next) => {
  next(ApiError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
};

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  let status = 500;
  let message = "Something went wrong on our side. Please try again.";
  let errors: unknown;

  if (err instanceof ApiError) {
    status = err.statusCode;
    message = err.message;
    errors = err.details;
  } else if (err?.type === "entity.parse.failed") {
    status = 400;
    message = "Invalid JSON in request body";
  } else if (err?.type === "entity.too.large") {
    status = 413;
    message = "Request body is too large";
  } else if (err?.code === 11000) {
    // MongoDB duplicate key
    status = 409;
    message = "A record with this value already exists";
  }

  if (status >= 500) console.error(err);

  res.status(status).json({
    success: false,
    message,
    ...(errors ? { errors } : {}),
    ...(env.NODE_ENV !== "production" && status === 500 ? { stack: err?.stack } : {}),
  });
};