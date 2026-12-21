import Stripe from "stripe";
import { ApiError } from "../utils/apiError.js";
import { env } from "./env.js";

let client: Stripe | undefined;

export function getStripe(): Stripe {
  if (!env.STRIPE_SECRET_KEY) {
    throw new ApiError(503, "Online payments are not configured yet. Please contact support.");
  }
  client ??= new Stripe(env.STRIPE_SECRET_KEY, { maxNetworkRetries: 2, timeout: 20_000 });
  return client;
}