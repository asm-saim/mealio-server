/// <reference path="./types/express.d.ts" />

import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import { env } from "./config/env.js";
import { getDb } from "./config/db.js";
import { ensureDb } from "./middlewares/ensureDb.js";
import { errorHandler, notFound } from "./middlewares/errorHandler.js";
import { asyncHandler } from "./utils/asyncHandler.js";

import meRoutes from "./modules/me/me.routes.js";
import categoryRoutes from "./modules/categories/category.routes.js";
import packageRoutes from "./modules/packages/package.routes.js";
import contactRoutes from "./modules/contact/contact.routes.js";
import reviewRoutes from "./modules/reviews/review.routes.js";
import statsRoutes from "./modules/stats/stats.routes.js";
import bookingRoutes from "./modules/bookings/booking.routes.js";
import notificationRoutes from "./modules/notifications/notification.routes.js";
import paymentRoutes from "./modules/payments/payment.routes.js";
import adminRoutes from "./modules/admin/admin.routes.js";
import analyticsRoutes from "./modules/analytics/analytics.routes.js";
import aiRoutes from "./modules/ai/ai.routes.js";
import { stripeWebhook } from "./modules/payments/payment.webhook.js";

const app = express();

// Behind Vercel's proxy: read the real visitor IP (needed by the rate limiter)
app.set("trust proxy", 1);

app.use(helmet());

app.use(
  cors({
    origin: env.CLIENT_URL.split(",").map((o) => o.trim()),
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

if (env.NODE_ENV !== "test") app.use(morgan("dev"));

// Stripe signs the RAW request body, so this route must come BEFORE express.json()
app.post(
  "/api/payments/webhook",
  express.raw({ type: "application/json" }),
  ensureDb,
  stripeWebhook
);

app.use(express.json({ limit: "1mb" }));

app.get("/", (_req, res) => {
  res.json({ name: "Mealio API", status: "running" });
});

// Does not touch the database
app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

// Everything below this line has a live database connection
app.use(ensureDb);

app.get(
  "/api/health/db",
  asyncHandler(async (_req, res) => {
    const db = getDb();
    await db.command({ ping: 1 });

    res.json({ status: "ok", database: db.databaseName });
  })
);

// Current user routes
app.use("/api/me", meRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/packages", packageRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/stats", statsRoutes);
app.use("/api/contact", contactRoutes);
app.use("/api/bookings", bookingRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/ai", aiRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;
