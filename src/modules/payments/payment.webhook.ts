import type { Request, Response } from "express";
import type Stripe from "stripe";
import { env } from "../../config/env.js";
import { getStripe } from "../../config/stripe.js";
import { handleStripeEvent } from "./payment.service.js";

export async function stripeWebhook(req: Request, res: Response) {
  const signature = req.headers["stripe-signature"];

  if (!env.STRIPE_WEBHOOK_SECRET) {
    res.status(503).json({ received: false, message: "Webhook secret is not configured" });
    return;
  }
  if (typeof signature !== "string") {
    res.status(400).json({ received: false, message: "Missing signature" });
    return;
  }

  let event: Stripe.Event;
  try {
    // req.body is the RAW body here (express.raw). A parsed body would fail this check.
    event = getStripe().webhooks.constructEvent(req.body, signature, env.STRIPE_WEBHOOK_SECRET);
  } catch {
    console.warn("Rejected a webhook with an invalid signature");
    res.status(400).json({ received: false, message: "Invalid signature" });
    return;
  }

  try {
    await handleStripeEvent(event);
    res.json({ received: true });
  } catch (error) {
    console.error("Webhook processing failed:", event.type, error);
    res.status(500).json({ received: false }); // Stripe retries on 5xx
  }
}