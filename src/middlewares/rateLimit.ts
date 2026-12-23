import { rateLimit } from "express-rate-limit";
import { env } from "../config/env.js";

const isProd = env.NODE_ENV === "production";

const make = (windowMs: number, limit: number, message: string) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({ success: false, message });
    },
  });

// Counters live in memory, so on serverless each instance counts separately.
// That still blocks floods; use a shared store (Redis) if you ever need strict limits.
export const aiLimiter = make(
  10 * 60_000,
  isProd ? 20 : 300,
  "You're sending messages very quickly. Please wait a few minutes and try again."
);

export const contactLimiter = make(
  60 * 60_000,
  isProd ? 8 : 300,
  "Too many messages sent from this connection. Please try again later."
);
