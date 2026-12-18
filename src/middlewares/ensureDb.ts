import type { RequestHandler } from "express";
import { connectDB } from "../config/db.js";

export const ensureDb: RequestHandler = async (_req, _res, next) => {
  try {
    await connectDB();
    next();
  } catch (err) {
    next(err);
  }
};
